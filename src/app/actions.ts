"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { limit, limitByIp } from "@/app/_lib/rate-limit";
import { currentUserId, endSession, requireUserId } from "@/app/_lib/session";
import {
  getSteamAccount,
  importFromSteam,
  inCooldown,
  type SteamAccount,
} from "@/lib/account/import";
import { getServerEnv } from "@/lib/env";
import { markSent } from "@/lib/binder/binder";
import { STARTER_PICKS } from "@/lib/onboarding/rules";
import {
  finishOnboarding,
  reopenOnboarding,
  saveStarterPicks,
  searchGames,
} from "@/lib/onboarding/starter";
import type { CardData } from "@/lib/cards/card";
import type { SlowDown } from "@/lib/rate-limit/rules";
import { getDb } from "@/lib/db";
import { dealCards } from "@/lib/deck/deck";
import { shareGamerType, stopSharing } from "@/lib/gamer-type/store";
import { recordSwipe, undoSwipe } from "@/lib/deck/swipes";
import {
  applySwipeProgress,
  reverseSwipeProgress,
  type SwipeProgress,
} from "@/lib/progression/store";

/**
 * Server Actions: functions the browser calls directly, as if they were local. Next.js turns
 * each call into a POST request. Anyone can send one, so every input is validated here,
 * and each is rate-limited (ADR 0038): over the limit, an action does nothing and returns
 * a SlowDown, which the page turns into a "slow down" message instead of an error.
 */

/**
 * The person's user ID, creating a guest on their first swipe; or a SlowDown if this
 * address has made too many guests lately (each cookie-less call would make another).
 */
async function userOrNewGuest(userId: string | null): Promise<string | SlowDown> {
  if (userId) return userId;
  return (await limitByIp("guest")) ?? requireUserId();
}

const appid = z.number().int().positive();

const swipeInput = z.object({
  appid,
  direction: z.enum(["want", "pass"]),
  // The person's local hour, for the Night Owl achievement. Not trusted for anything else.
  localHour: z.number().int().min(0).max(23).optional(),
});

/**
 * Record a swipe, award its XP and check achievements. The first swipe creates the guest
 * account and its session cookie.
 */
export async function swipeAction(
  input: z.input<typeof swipeInput>,
): Promise<SwipeProgress | SlowDown> {
  const { appid, direction, localHour } = swipeInput.parse(input);
  const known = await currentUserId();
  const slow = await limit("swipe", known);
  if (slow) return slow;
  const userId = await userOrNewGuest(known);
  if (typeof userId !== "string") return userId;
  const db = getDb();
  await recordSwipe(db, userId, appid, direction);
  return applySwipeProgress(db, userId, appid, direction, localHour ?? null);
}

/** Undo a swipe and take back its XP. Returns the new XP total (null if nothing changed). */
export async function undoSwipeAction(input: { appid: number }): Promise<number | null | SlowDown> {
  const parsed = z.object({ appid }).parse(input);
  const userId = await currentUserId();
  if (!userId) return null;
  const slow = await limit("write", userId);
  if (slow) return slow;
  const db = getDb();
  const direction = await undoSwipe(db, userId, parsed.appid);
  return direction ? reverseSwipeProgress(db, userId, parsed.appid, direction) : null;
}

const moreInput = z.object({ exclude: z.array(appid).max(500) });

/** The next cards for the deck, skipping everything the browser already has. */
export async function moreCardsAction(
  input: z.input<typeof moreInput>,
): Promise<CardData[] | SlowDown> {
  const { exclude } = moreInput.parse(input);
  const userId = await currentUserId();
  return (await limit("deal", userId)) ?? dealCards({ userId, exclude, limit: 10 });
}

// ── Binder (ADR 0021) ──────────────────────────────────────────────────────────────────

/**
 * Note that "Wishlist on Steam" was clicked for a game. Returns when it was first sent
 * (null if it isn't on this person's want list, or was already marked).
 */
export async function markSentAction(input: { appid: number }): Promise<string | null> {
  const parsed = z.object({ appid }).parse(input);
  const userId = await currentUserId();
  if (!userId || (await limit("write", userId))) return null;
  return markSent(getDb(), userId, parsed.appid);
}

/**
 * Take a game out of the binder. It becomes a pass, so the deck won't deal it again.
 * XP isn't changed: the swipe still happened.
 */
export async function removeFromBinderAction(input: { appid: number }): Promise<SlowDown | null> {
  const parsed = z.object({ appid }).parse(input);
  const userId = await currentUserId();
  if (!userId) return null;
  const slow = await limit("write", userId);
  if (!slow) await recordSwipe(getDb(), userId, parsed.appid, "pass");
  return slow;
}

// ── Onboarding (ADR 0023) ─────────────────────────────────────────────────────────────

/** Search the catalog by name for the starter-picks screen. */
export async function searchGamesAction(input: { query: string }): Promise<CardData[] | SlowDown> {
  const { query } = z.object({ query: z.string().max(80) }).parse(input);
  return (await limit("search", await currentUserId())) ?? searchGames(query);
}

const picksInput = z.object({
  appids: z
    .array(appid)
    .length(STARTER_PICKS)
    .refine((ids) => new Set(ids).size === ids.length, "Each pick must be a different game"),
});

/**
 * Save the 3 starter picks, creating the guest on the way, then refresh the page so the
 * server deals a deck seeded by them.
 */
export async function saveStarterPicksAction(
  input: z.input<typeof picksInput>,
): Promise<SlowDown | null> {
  const { appids } = picksInput.parse(input);
  const known = await currentUserId();
  const userId = (await limit("write", known)) ?? (await userOrNewGuest(known));
  if (typeof userId !== "string") return userId;
  await saveStarterPicks(getDb(), userId, appids);
  refresh();
  return null;
}

/**
 * Skip the picker. A first-time visitor gets random cards (the guest is created so the
 * choice is remembered); someone re-picking keeps the picks they had.
 */
export async function skipStarterPicksAction(): Promise<SlowDown | null> {
  const known = await currentUserId();
  const userId = (await limit("write", known)) ?? (await userOrNewGuest(known));
  if (typeof userId !== "string") return userId;
  await finishOnboarding(getDb(), userId);
  refresh();
  return null;
}

/** Pick your 3 games again: back to the picker, pre-filled with the current picks. */
export async function repickStarterAction(): Promise<void> {
  const userId = await currentUserId();
  if (userId && !(await limit("write", userId))) await reopenOnboarding(getDb(), userId);
  redirect("/");
}

// ── Steam sign-in and import (Milestone 3; ADRs 0026, 0027) ───────────────────────────
// Signing IN is a redirect to Steam and back (src/app/api/auth/steam/), not an action.

export type ImportResult =
  | { ok: true; account: SteamAccount }
  | { ok: false; problem: "not_signed_in" | "not_configured" | "steam_unavailable" };

/**
 * Read this person's profile, library and wishlist from Steam. Used by the import screen
 * after sign-in and by "Refresh from Steam". Within a minute of the last import it returns
 * that one instead: each import spends our API key's calls, so it can't be spammed. That
 * cooldown is its rate limit; it isn't counted again here.
 */
export async function importFromSteamAction(): Promise<ImportResult> {
  const userId = await currentUserId();
  const db = getDb();
  const account = await getSteamAccount(db, userId);
  if (!userId || !account) return { ok: false, problem: "not_signed_in" };
  if (account.report && inCooldown(account.importedAt ? new Date(account.importedAt) : null)) {
    return { ok: true, account };
  }

  const apiKey = getServerEnv().STEAM_API_KEY;
  if (!apiKey) return { ok: false, problem: "not_configured" };
  try {
    await importFromSteam(db, userId, apiKey);
  } catch (error) {
    // Labels only: Steam errors never include URLs, which carry the key (lib/steam/http.ts).
    console.warn(`Steam import failed: ${error instanceof Error ? error.message : String(error)}`);
    return { ok: false, problem: "steam_unavailable" };
  }
  return { ok: true, account: (await getSteamAccount(db, userId))! };
}

// ── Gamer Type sharing (Milestone 5; ADR 0034) ────────────────────────────────────────

/**
 * Make (or reuse) the share link for this person's Gamer Type. Returns its code, or null
 * when there's nothing shareable: guests and provisional types (from swipes) can't share.
 */
export async function shareTypeAction(): Promise<string | null> {
  const userId = await currentUserId();
  if (!userId || (await limit("write", userId))) return null;
  if (!(await getSteamAccount(getDb(), userId))) return null;
  return shareGamerType(getDb(), userId);
}

/**
 * Take the share link down. Anyone holding the old link now gets "not found". Not rate
 * limited: taking something private back must always work, and it's one small delete.
 */
export async function stopSharingAction(): Promise<void> {
  const userId = await currentUserId();
  if (userId) await stopSharing(getDb(), userId);
}

/** Sign out of this browser. Its next visit starts as a new guest. */
export async function signOutAction(): Promise<void> {
  await endSession();
  redirect("/");
}
