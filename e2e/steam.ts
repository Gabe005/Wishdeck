import type { BrowserContext } from "@playwright/test";
import { isNull, like, sql } from "drizzle-orm";
import { applySteamSnapshot } from "@/lib/account/import";
import type { ImportReport } from "@/lib/account/privacy";
import { signInWithSteam } from "@/lib/account/sign-in";
import { getDb } from "@/lib/db";
import { recordSwipe } from "@/lib/deck/swipes";
import { games, users } from "@/lib/db/schema";
import { createSession, deleteSession, findSessionUser } from "@/lib/session/store";
import type { SteamSnapshot } from "@/lib/steam/player";

/**
 * Signing in through Steam, for browser tests (ADR 0031). Playwright can't log in on
 * steamcommunity.com (that needs a real password), so a test does what the callback does
 * once Steam has vouched for someone: signInWithSteam (the real merge), then a fresh
 * session in the cookie jar. The import uses a recorded snapshot instead of Steam.
 *
 * No test-only login exists in the app itself: this file reaches into the database from
 * the test runner, like guests.ts does. The OpenID checks have their own unit tests.
 */

/**
 * Fake SteamID64s. Real individual accounts start at 76561197960265728, so anything with
 * "76561190" in front can never be a real person. Tests delete these users afterwards.
 */
const FAKE_PREFIX = "765611900000";
export const fakeSteamId = (n: number) => `${FAKE_PREFIX}${String(n).padStart(5, "0")}`;

type Snapshot = Omit<SteamSnapshot, "steamId">;

export async function signInAs(
  context: BrowserContext,
  baseURL: string,
  steamId: string,
  snapshot?: Snapshot,
): Promise<{ userId: string; merged: boolean; report: ImportReport | null }> {
  const db = getDb();
  const old = (await context.cookies(baseURL)).find((c) => c.name === "wd_session");
  const current = old ? await findSessionUser(db, old.value) : null;

  const { userId, merged } = await signInWithSteam(db, steamId, current);
  if (old) await deleteSession(db, old.value); // as startSession does: never reuse a token
  const session = await createSession(db, userId);
  await context.addCookies([
    {
      name: "wd_session",
      value: session.token,
      url: baseURL,
      httpOnly: true,
      sameSite: "Lax",
      expires: Math.floor(session.expiresAt.getTime() / 1000),
    },
  ]);

  const report = snapshot ? await applySteamSnapshot(db, userId, { steamId, ...snapshot }) : null;
  return { userId, merged, report };
}

/** A Steam account that already has Wishdeck data, as if from another device. */
export async function createSteamAccount(steamId: string, wants: number[]): Promise<string> {
  const db = getDb();
  const { userId } = await signInWithSteam(db, steamId, null);
  for (const appid of wants) await recordSwipe(db, userId, appid, "want");
  return userId;
}

/** A public profile with readable library and wishlist. */
export function publicSnapshot(
  owned: { appid: number; minutes: number }[],
  wishlist: number[] = [],
): Snapshot {
  return {
    personaName: "Test Collector",
    avatarUrl: null,
    visibility: 3,
    library: owned.map(({ appid, minutes }) => ({
      appid,
      playtimeMinutes: minutes,
      playtimeRecentMinutes: null,
      lastPlayedAt: null,
    })),
    wishlist: wishlist.map((appid) => ({ appid, priority: null, addedAt: null })),
  };
}

/** What Steam gives for a friends-only profile: a name, and nothing else. */
export const privateSnapshot: Snapshot = {
  personaName: "Private Collector",
  avatarUrl: null,
  visibility: 2,
  library: null,
  wishlist: null,
};

/** Every listed catalog game, best-known first. */
export async function catalogAppids(): Promise<number[]> {
  const rows = await getDb()
    .select({ appid: games.appid })
    .from(games)
    .where(isNull(games.delistedAt))
    .orderBy(sql`${games.popularityRank} nulls last`);
  return rows.map((r) => r.appid);
}

/** Delete every fake Steam user (and, by cascade, their swipes, library and sessions). */
export async function deleteFakeSteamUsers(): Promise<void> {
  await getDb()
    .delete(users)
    .where(like(users.steamId, `${FAKE_PREFIX}%`));
}
