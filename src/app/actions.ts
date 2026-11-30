"use server";

import { z } from "zod";
import { currentUserId, requireUserId } from "@/app/_lib/session";
import type { CardData } from "@/lib/cards/card";
import { getDb } from "@/lib/db";
import { dealCards } from "@/lib/deck/deck";
import { recordSwipe, undoSwipe } from "@/lib/deck/swipes";

/**
 * Server Actions: functions the browser calls directly, as if they were local. Next.js turns
 * each call into a POST request. Anyone can send one, so every input is validated here.
 */

const appid = z.number().int().positive();

const swipeInput = z.object({ appid, direction: z.enum(["want", "pass"]) });

/** Record a swipe. The first swipe creates the guest account and its session cookie. */
export async function swipeAction(input: z.input<typeof swipeInput>): Promise<void> {
  const { appid, direction } = swipeInput.parse(input);
  const userId = await requireUserId();
  await recordSwipe(getDb(), userId, appid, direction);
}

export async function undoSwipeAction(input: { appid: number }): Promise<void> {
  const parsed = z.object({ appid }).parse(input);
  const userId = await currentUserId();
  if (userId) await undoSwipe(getDb(), userId, parsed.appid);
}

const moreInput = z.object({ exclude: z.array(appid).max(500) });

/** The next cards for the deck, skipping everything the browser already has. */
export async function moreCardsAction(input: z.input<typeof moreInput>): Promise<CardData[]> {
  const { exclude } = moreInput.parse(input);
  return dealCards({ userId: await currentUserId(), exclude, limit: 10 });
}
