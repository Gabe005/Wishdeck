"use server";

import { z } from "zod";
import { currentUserId, requireUserId } from "@/app/_lib/session";
import type { CardData } from "@/lib/cards/card";
import { getDb } from "@/lib/db";
import { dealCards } from "@/lib/deck/deck";
import { recordSwipe, undoSwipe } from "@/lib/deck/swipes";
import {
  applySwipeProgress,
  reverseSwipeProgress,
  type SwipeProgress,
} from "@/lib/progression/store";

/**
 * Server Actions: functions the browser calls directly, as if they were local. Next.js turns
 * each call into a POST request. Anyone can send one, so every input is validated here.
 */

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
export async function swipeAction(input: z.input<typeof swipeInput>): Promise<SwipeProgress> {
  const { appid, direction, localHour } = swipeInput.parse(input);
  const userId = await requireUserId();
  const db = getDb();
  await recordSwipe(db, userId, appid, direction);
  return applySwipeProgress(db, userId, appid, direction, localHour ?? null);
}

/** Undo a swipe and take back its XP. Returns the new XP total (null if nothing changed). */
export async function undoSwipeAction(input: { appid: number }): Promise<number | null> {
  const parsed = z.object({ appid }).parse(input);
  const userId = await currentUserId();
  if (!userId) return null;
  const db = getDb();
  const direction = await undoSwipe(db, userId, parsed.appid);
  return direction ? reverseSwipeProgress(db, userId, parsed.appid, direction) : null;
}

const moreInput = z.object({ exclude: z.array(appid).max(500) });

/** The next cards for the deck, skipping everything the browser already has. */
export async function moreCardsAction(input: z.input<typeof moreInput>): Promise<CardData[]> {
  const { exclude } = moreInput.parse(input);
  return dealCards({ userId: await currentUserId(), exclude, limit: 10 });
}
