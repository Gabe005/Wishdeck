import { sql } from "drizzle-orm";
import type { CardData } from "@/lib/cards/card";
import { cardsFor } from "@/lib/cards/queries";
import { getDb } from "@/lib/db";
import { getCatalog } from "@/lib/recommender/catalog";
import { deal } from "@/lib/recommender/deal";
import { seededRandom } from "@/lib/recommender/math";
import { loadSignals } from "@/lib/recommender/signals";
import { buildTaste } from "@/lib/recommender/taste";

/**
 * Which cards to deal next: the recommender (Milestone 4, ADRs 0006 and 0032).
 *
 * 1. Build your taste vector from everything you've told us: hours played, your Steam
 *    wishlist, your swipes and your starter picks (src/lib/recommender/taste.ts).
 * 2. Score every game you could be dealt by how closely its tags match your taste, nudged
 *    by review quality (rank.ts). Never: games you own, have on your Steam wishlist, have
 *    swiped, picked as a starter, or already hold in the browser.
 * 3. Draw 8 of every 10 cards from the best 300 matches, weighted toward the top, and 2
 *    wildcards from well-reviewed tags you haven't explored (deal.ts).
 *
 * A brand-new guest with no signals gets random Positive-or-better games, as in Milestone 2.
 */
export interface DealOptions {
  userId: string | null;
  /** Games already in the browser's deck or history. */
  exclude: number[];
  limit?: number;
  /** Fixes the shuffle, for tests. */
  seed?: number;
}

export async function dealCards({
  userId,
  exclude,
  limit = 10,
  seed,
}: DealOptions): Promise<CardData[]> {
  const [catalog, user] = await Promise.all([getCatalog(), loadSignals(getDb(), userId)]);
  const hand = deal({
    catalog,
    taste: buildTaste(catalog, user.signals),
    exclude: new Set([...exclude, ...user.exclude]),
    limit,
    random: seed === undefined ? Math.random : seededRandom(seed),
  });
  if (hand.length === 0) return [];

  const cards = await cardsFor(sql`
    select appid, slot from (values ${sql.join(
      hand.map((p, i) => sql`(${p.appid}::int, ${i}::int)`),
      sql`, `,
    )}) as dealt(appid, slot)
  `);
  const reasons = new Map(hand.map((p) => [p.appid, p.reason]));
  return cards.map((card) => ({ ...card, reason: reasons.get(card.appid) ?? null }));
}
