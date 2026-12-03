import { and, eq, isNull, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { planMerge, type UserData } from "@/lib/account/merge";
import { starterPicks, swipes, userAchievements, users, wishlistItems } from "@/lib/db/schema";

/**
 * Who you are after a verified Steam login (ADRs 0004, 0025). Runs in one transaction, so
 * a failure halfway leaves both the guest and the account untouched.
 *
 * | You were...                   | Steam account is new        | Steam account already exists     |
 * | ----------------------------- | --------------------------- | -------------------------------- |
 * | a guest (swipes on this device) | the guest row becomes it  | the guest merges into it         |
 * | nobody (no session)           | a new account               | that account                     |
 * | signed in as another account  | a new account               | that account (no merge: two      |
 * |                               |                             | Steam accounts never mix)        |
 *
 * The session itself is replaced by the caller (src/app/api/auth/steam/callback).
 */

type Db = NodePgDatabase;
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

export interface SignInResult {
  userId: string;
  /** True when a guest's data was merged into an existing account. */
  merged: boolean;
}

export async function signInWithSteam(
  db: Db,
  steamId: string,
  currentUserId: string | null,
): Promise<SignInResult> {
  if (!/^7656119\d{10}$/.test(steamId)) throw new Error("signInWithSteam: not a SteamID64");
  try {
    return await db.transaction((tx) => signIn(tx, steamId, currentUserId));
  } catch (error) {
    // Two sign-ins for the same new Steam account at once: one claims steam_id first and
    // the other hits the unique constraint. Running again finds the account.
    if (isUniqueViolation(error)) {
      return db.transaction((tx) => signIn(tx, steamId, currentUserId));
    }
    throw error;
  }
}

/** Postgres error 23505. Drizzle wraps driver errors, so look at the cause too. */
function isUniqueViolation(error: unknown): boolean {
  const e = error as { code?: string; cause?: { code?: string } } | null;
  return e?.code === "23505" || e?.cause?.code === "23505";
}

async function signIn(
  tx: Tx,
  steamId: string,
  currentUserId: string | null,
): Promise<SignInResult> {
  const [current] = currentUserId
    ? await tx
        .select({ id: users.id, steamId: users.steamId })
        .from(users)
        .where(eq(users.id, currentUserId))
    : [];
  const guest = current && current.steamId === null ? current : null;
  const [existing] = await tx
    .select({ id: users.id })
    .from(users)
    .where(eq(users.steamId, steamId))
    .for("update");

  if (!existing) {
    if (guest) {
      await tx
        .update(users)
        .set({ steamId, lastSeenAt: sql`now()` })
        .where(and(eq(users.id, guest.id), isNull(users.steamId)));
      return { userId: guest.id, merged: false };
    }
    const [created] = await tx.insert(users).values({ steamId }).returning({ id: users.id });
    return { userId: created!.id, merged: false };
  }

  await tx
    .update(users)
    .set({ lastSeenAt: sql`now()` })
    .where(eq(users.id, existing.id));
  if (!guest || guest.id === existing.id) return { userId: existing.id, merged: false };

  // One transaction is one connection: its queries run one after another.
  const accountData = await loadUserData(tx, existing.id);
  const guestData = await loadUserData(tx, guest.id);
  const merged = planMerge(accountData, guestData);
  await writeUserData(tx, existing.id, merged, {
    picksChanged: accountData.starterPicks.length === 0,
  });
  // Its swipes, picks and sessions go with it (on delete cascade).
  await tx.delete(users).where(eq(users.id, guest.id));
  return { userId: existing.id, merged: true };
}

async function loadUserData(tx: Tx, userId: string): Promise<UserData> {
  const swipeRows = await tx
    .select({ appid: swipes.appid, direction: swipes.direction, createdAt: swipes.createdAt })
    .from(swipes)
    .where(eq(swipes.userId, userId));
  const wantRows = await tx
    .select({
      appid: wishlistItems.appid,
      createdAt: wishlistItems.createdAt,
      sentToSteamAt: wishlistItems.sentToSteamAt,
      confirmedOnSteamAt: wishlistItems.confirmedOnSteamAt,
    })
    .from(wishlistItems)
    .where(eq(wishlistItems.userId, userId));
  const pickRows = await tx
    .select({ appid: starterPicks.appid })
    .from(starterPicks)
    .where(eq(starterPicks.userId, userId));
  const achievementRows = await tx
    .select({
      achievementId: userAchievements.achievementId,
      unlockedAt: userAchievements.unlockedAt,
    })
    .from(userAchievements)
    .where(eq(userAchievements.userId, userId));
  const [user] = await tx
    .select({ xp: users.xp, onboardedAt: users.onboardedAt })
    .from(users)
    .where(eq(users.id, userId));
  return {
    swipes: swipeRows,
    wants: wantRows,
    starterPicks: pickRows.map((p) => p.appid),
    achievements: achievementRows,
    xp: user?.xp ?? 0,
    onboardedAt: user?.onboardedAt ?? null,
  };
}

/** Postgres allows 65,535 parameters per statement; 1,000 rows stays far below. */
const CHUNK = 1000;
const chunks = <T>(rows: T[]) =>
  Array.from({ length: Math.ceil(rows.length / CHUNK) }, (_, i) =>
    rows.slice(i * CHUNK, (i + 1) * CHUNK),
  );

/** Replace the account's swipes, want list, picks and achievements with the merged set. */
async function writeUserData(
  tx: Tx,
  userId: string,
  data: UserData,
  { picksChanged }: { picksChanged: boolean },
): Promise<void> {
  await tx.delete(swipes).where(eq(swipes.userId, userId));
  await tx.delete(wishlistItems).where(eq(wishlistItems.userId, userId));
  await tx.delete(userAchievements).where(eq(userAchievements.userId, userId));
  for (const rows of chunks(data.swipes)) {
    await tx.insert(swipes).values(rows.map((s) => ({ ...s, userId })));
  }
  for (const rows of chunks(data.wants)) {
    await tx.insert(wishlistItems).values(rows.map((w) => ({ ...w, userId })));
  }
  for (const rows of chunks(data.achievements)) {
    await tx.insert(userAchievements).values(rows.map((a) => ({ ...a, userId })));
  }
  // Picks change only when the account had none (see planMerge).
  if (picksChanged && data.starterPicks.length > 0) {
    await tx.insert(starterPicks).values(data.starterPicks.map((appid) => ({ userId, appid })));
  }
  await tx
    .update(users)
    .set({ xp: data.xp, onboardedAt: data.onboardedAt })
    .where(eq(users.id, userId));
}
