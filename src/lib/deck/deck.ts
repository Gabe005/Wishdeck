import { sql } from "drizzle-orm";
import type { CardData } from "@/lib/cards/card";
import { cardsFor } from "@/lib/cards/queries";

/**
 * Which cards to deal next.
 *
 * Milestone 2 ordering (temporary; the recommender replaces it in Milestone 4): random
 * picks from the 3,000 most-reviewed games rated Positive or better, never repeating a
 * game this person has already swiped or is already holding in their deck.
 */
export interface DealOptions {
  userId: string | null;
  /** Games already in the browser's deck or history. */
  exclude: number[];
  limit?: number;
}

export const POOL_SIZE = 3000;
export const MIN_REVIEW_SCORE = 7; // 7 = Positive, 8 = Very Positive, 9 = Overwhelmingly

export function dealCards({ userId, exclude, limit = 10 }: DealOptions): Promise<CardData[]> {
  const notExcluded =
    exclude.length > 0
      ? sql`and g.appid not in (${sql.join(
          exclude.map((id) => sql`${id}`),
          sql`, `,
        )})`
      : sql``;
  const notSwiped = userId
    ? sql`and not exists (select 1 from swipes s where s.user_id = ${userId} and s.appid = g.appid)`
    : sql``;

  return cardsFor(sql`
    select appid, row_number() over () as slot
    from (
      select g.appid
      from games g
      where g.delisted_at is null
        and g.popularity_rank <= ${POOL_SIZE}
        and g.review_score >= ${MIN_REVIEW_SCORE}
        ${notExcluded}
        ${notSwiped}
      order by random()
      limit ${limit}
    ) picked
  `);
}
