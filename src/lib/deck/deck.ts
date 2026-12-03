import { sql } from "drizzle-orm";
import type { CardData } from "@/lib/cards/card";
import { cardsFor } from "@/lib/cards/queries";

/**
 * Which cards to deal next.
 *
 * Milestone 2 ordering (temporary; the recommender replaces it in Milestone 4), from the
 * whole catalog, among games rated Positive or better, never repeating a game this person
 * has already swiped, is holding in their deck, or named as a starter pick:
 *
 * - **With starter picks** (ADR 0023): most cards are drawn at random from the games whose
 *   tags best match the picks' tags; the rest are wildcards from the whole catalog, so the
 *   deck can still surprise you.
 * - **Without picks**: every card is drawn at random from the whole catalog.
 *
 * Drawing from the whole catalog (not just the most-reviewed games) matters because rarity
 * means obscurity (ADR 0019): a deck of only famous games would never deal a Holo. Neither
 * draw weighs popularity, so the deck's pull rates match the catalog: about 1 card in 12 is
 * a Holo.
 *
 * The tag match is a dot product of TF-IDF tag scores (ADR 0006): your taste vector is the
 * sum of your picks' tag scores, and a game's match is the sum, over the tags it shares
 * with you, of its score times yours. Distinctive shared tags ("Souls-like") count for
 * more than common ones ("Action").
 */
export interface DealOptions {
  userId: string | null;
  /** Games already in the browser's deck or history. */
  exclude: number[];
  limit?: number;
}

export const MIN_REVIEW_SCORE = 7; // 7 = Positive, 8 = Very Positive, 9 = Overwhelmingly

/** The share of each deal drawn from the best tag matches; the rest are wildcards. */
export const MATCHED_SHARE = 0.7;

/**
 * How many of the best-matching games the matched cards are drawn from. Big enough that
 * the deck doesn't deal the same top matches to everyone, small enough to stay on taste.
 */
export const MATCH_POOL = 400;

export function dealCards({ userId, exclude, limit = 10 }: DealOptions): Promise<CardData[]> {
  const matchedCount = Math.round(limit * MATCHED_SHARE);
  const notExcluded =
    exclude.length > 0
      ? sql`and g.appid not in (${sql.join(
          exclude.map((id) => sql`${id}`),
          sql`, `,
        )})`
      : sql``;
  const notSwiped = userId
    ? sql`and not exists (select 1 from swipes s where s.user_id = ${userId} and s.appid = g.appid)
          and not exists (select 1 from starter_picks p where p.user_id = ${userId} and p.appid = g.appid)`
    : sql``;

  // With no user (or no picks) the taste vector is empty: no matched cards, all wildcards.
  return cardsFor(sql`
    with taste as (
      select gt.tag_id, sum(gt.score) as weight
      from starter_picks p
      join game_tags gt on gt.appid = p.appid
      where p.user_id = ${userId} and gt.score is not null
      group by gt.tag_id
    ),
    eligible as (
      select g.appid
      from games g
      where g.delisted_at is null
        and g.review_score >= ${MIN_REVIEW_SCORE}
        ${notExcluded}
        ${notSwiped}
    ),
    best_matches as (
      select e.appid
      from eligible e
      join game_tags gt on gt.appid = e.appid
      join taste t on t.tag_id = gt.tag_id
      group by e.appid
      order by sum(gt.score * t.weight) desc
      limit ${MATCH_POOL}
    ),
    matched as (
      select appid from best_matches order by random() limit ${matchedCount}
    ),
    wildcards as (
      select appid from eligible
      where appid not in (select appid from matched)
      order by random()
      limit (${limit} - (select count(*) from matched))
    )
    select appid, row_number() over (order by random()) as slot
    from (select appid from matched union all select appid from wildcards) dealt
  `);
}
