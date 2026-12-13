import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import {
  classify,
  privacyIssues,
  type ImportReport,
  type PrivacyIssue,
} from "@/lib/account/privacy";
import { ownedGames, steamWishlist, users, wishlistItems } from "@/lib/db/schema";
import { computeGamerType } from "@/lib/gamer-type/store";
import { fetchSteamSnapshot, type SteamSnapshot } from "@/lib/steam/player";

/**
 * The Steam import (ADR 0027): profile, library with playtime, and wishlist.
 *
 * - **Steam is the source of truth.** Each import replaces the stored library and wishlist,
 *   and a part that turned private is forgotten, not kept from last time.
 * - **"Sent" becomes "On Steam"** (ADR 0021): binder cards found on the Steam wishlist get
 *   confirmed_on_steam_at, once.
 * - **A readable library replaces the starter picks** (ADR 0029): with enough played games
 *   in our catalog to seed the deck, the first-visit picker is skipped.
 * - **The Gamer Type is worked out again** (ADR 0034) from the fresh library, and stored.
 * - Runs after sign-in on the import screen, on "Refresh from Steam", and by itself in the
 *   background when the last import is over a day old.
 */

type Db = NodePgDatabase;

/** Older than this, the next visit re-imports in the background. */
export const IMPORT_MAX_AGE_MS = 24 * 60 * 60 * 1000;
/** "Refresh from Steam" does nothing more often than this: it spends our API key's calls. */
export const REFRESH_COOLDOWN_MS = 60 * 1000;
/** Played games in our catalog needed to skip the starter picks. */
export const PLAYED_GAMES_TO_SKIP_PICKS = 3;

export function importIsStale(importedAt: Date | null, now = new Date()): boolean {
  return !importedAt || now.getTime() - importedAt.getTime() > IMPORT_MAX_AGE_MS;
}

export function inCooldown(importedAt: Date | null, now = new Date()): boolean {
  return !!importedAt && now.getTime() - importedAt.getTime() < REFRESH_COOLDOWN_MS;
}

/** One row per game: Steam shouldn't repeat an appid, but the primary key would refuse it. */
const uniqueBy = <T extends { appid: number }>(rows: T[]) => [
  ...new Map(rows.map((row) => [row.appid, row])).values(),
];

const CHUNK = 1000;
const chunks = <T>(rows: T[]) =>
  Array.from({ length: Math.ceil(rows.length / CHUNK) }, (_, i) =>
    rows.slice(i * CHUNK, (i + 1) * CHUNK),
  );

/** Write a snapshot (from Steam, or recorded in tests) and return what it could read. */
export async function applySteamSnapshot(
  db: Db,
  userId: string,
  snapshot: SteamSnapshot,
): Promise<ImportReport> {
  const library = snapshot.library && uniqueBy(snapshot.library);
  const wishlist = snapshot.wishlist && uniqueBy(snapshot.wishlist);
  const readable = classify({
    visibility: snapshot.visibility,
    playtimes: library?.map((game) => game.playtimeMinutes) ?? null,
    wishlistCount: wishlist?.length ?? null,
  });

  const report = await db.transaction(async (tx) => {
    // One import per person at a time: a second one waits here instead of colliding.
    await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for("update");

    await tx.delete(ownedGames).where(eq(ownedGames.userId, userId));
    for (const rows of chunks(library ?? [])) {
      await tx.insert(ownedGames).values(rows.map((game) => ({ ...game, userId })));
    }
    await tx.delete(steamWishlist).where(eq(steamWishlist.userId, userId));
    for (const rows of chunks(wishlist ?? [])) {
      await tx.insert(steamWishlist).values(rows.map((item) => ({ ...item, userId })));
    }

    const confirmed = await tx
      .update(wishlistItems)
      .set({ confirmedOnSteamAt: sql`now()` })
      .where(
        and(
          eq(wishlistItems.userId, userId),
          isNull(wishlistItems.confirmedOnSteamAt),
          inArray(
            wishlistItems.appid,
            tx
              .select({ appid: steamWishlist.appid })
              .from(steamWishlist)
              .where(eq(steamWishlist.userId, userId)),
          ),
        ),
      )
      .returning({ appid: wishlistItems.appid });

    const {
      rows: [catalog],
    } = await tx.execute<{ in_catalog: number; played: number }>(sql`
      select count(*)::int as in_catalog,
             count(*) filter (where o.playtime_minutes > 0)::int as played
      from owned_games o
      join games g on g.appid = o.appid and g.delisted_at is null
      where o.user_id = ${userId}
    `);

    const report: ImportReport = {
      ...readable,
      ownedCount: library?.length ?? 0,
      ownedInCatalog: catalog?.in_catalog ?? 0,
      playtimeMinutes: library?.reduce((sum, game) => sum + game.playtimeMinutes, 0) ?? 0,
      wishlistCount: wishlist?.length ?? 0,
      newlyConfirmed: confirmed.length,
    };
    const skipsPicks = (catalog?.played ?? 0) >= PLAYED_GAMES_TO_SKIP_PICKS;
    await tx
      .update(users)
      .set({
        personaName: snapshot.personaName,
        avatarUrl: snapshot.avatarUrl,
        steamImportedAt: sql`now()`,
        steamImport: report,
        lastSeenAt: sql`now()`,
        ...(skipsPicks && { onboardedAt: sql`coalesce(${users.onboardedAt}, now())` }),
      })
      .where(eq(users.id, userId));
    return report;
  });

  // Outside the transaction: a Gamer Type that can't be worked out must not undo the import.
  await computeGamerType(db, userId).catch((error: unknown) => {
    console.warn(`Gamer Type failed: ${error instanceof Error ? error.message : error}`);
  });
  return report;
}

/** Fetch this person's Steam data and store it. Throws if Steam can't be read. */
export async function importFromSteam(
  db: Db,
  userId: string,
  apiKey: string,
): Promise<ImportReport> {
  const [user] = await db
    .select({ steamId: users.steamId })
    .from(users)
    .where(eq(users.id, userId));
  if (!user?.steamId)
    throw new Error("importFromSteam: this person hasn't signed in through Steam");
  return applySteamSnapshot(db, userId, await fetchSteamSnapshot(apiKey, user.steamId));
}

/**
 * Claim a background re-import: true for exactly one caller once the data is a day old.
 * The clock is moved forward first, so ten tabs opening at once start one import, not ten.
 */
export async function claimStaleImport(db: Db, userId: string): Promise<boolean> {
  const claimed = await db
    .update(users)
    .set({ steamImportedAt: sql`now()` })
    .where(
      and(
        eq(users.id, userId),
        sql`${users.steamId} is not null`,
        sql`(${users.steamImportedAt} is null or ${users.steamImportedAt} < now() - make_interval(secs => ${IMPORT_MAX_AGE_MS / 1000}))`,
      ),
    )
    .returning({ id: users.id });
  return claimed.length > 0;
}

export interface SteamAccount {
  personaName: string | null;
  avatarUrl: string | null;
  importedAt: string | null;
  report: ImportReport | null;
  issues: PrivacyIssue[];
}

/** The signed-in person's Steam side, for the HUD and the import screen. Null for guests. */
export async function getSteamAccount(db: Db, userId: string | null): Promise<SteamAccount | null> {
  if (!userId) return null;
  const [user] = await db
    .select({
      steamId: users.steamId,
      personaName: users.personaName,
      avatarUrl: users.avatarUrl,
      importedAt: users.steamImportedAt,
      report: users.steamImport,
    })
    .from(users)
    .where(eq(users.id, userId));
  if (!user?.steamId) return null;
  return {
    personaName: user.personaName,
    avatarUrl: user.avatarUrl,
    importedAt: user.importedAt?.toISOString() ?? null,
    report: user.report,
    issues: privacyIssues(user.report),
  };
}
