import { sql, type SQL } from "drizzle-orm";
import type { CardData } from "@/lib/cards/card";
import { getDb } from "@/lib/db";

/** The columns of one card row, as returned by the SQL below. */
interface CardRow extends Record<string, unknown> {
  appid: number;
  name: string;
  short_description: string;
  header_image: string;
  is_free: boolean;
  price_cents: number | null;
  original_price_cents: number | null;
  discount_pct: number;
  review_count: number;
  review_pct: number;
  review_score: number;
  review_label: string;
  popularity_rank: number | null;
  catalog_size: number;
  top_tags: string[] | null;
}

const toCard = (r: CardRow): CardData => ({
  appid: r.appid,
  name: r.name,
  shortDescription: r.short_description,
  headerImage: r.header_image,
  isFree: r.is_free,
  priceCents: r.price_cents,
  originalPriceCents: r.original_price_cents,
  discountPct: r.discount_pct,
  reviewCount: r.review_count,
  reviewPct: r.review_pct,
  reviewScore: r.review_score,
  reviewLabel: r.review_label,
  popularityRank: r.popularity_rank,
  catalogSize: Number(r.catalog_size),
  topTags: r.top_tags ?? [],
});

/**
 * Card rows for the given picks. `picks` must select (appid, slot); cards come back in
 * slot order. Each card's type line uses its 3 most *distinctive* tags (highest TF-IDF
 * score), not its most-voted ones, so Elden Ring reads "Souls-like", not "Action".
 */
export async function cardsFor(picks: SQL): Promise<CardData[]> {
  const { rows } = await getDb().execute<CardRow>(sql`
    with picks as (${picks}),
    first_pick as (
      select distinct on (appid) appid, slot from picks order by appid, slot
    )
    select g.appid, g.name, g.short_description, g.header_image, g.is_free,
           g.price_cents, g.original_price_cents, g.discount_pct, g.review_count,
           g.review_pct, g.review_score, g.review_label, g.popularity_rank,
           (select count(*) from games where delisted_at is null)::int as catalog_size,
           tags.top_tags
    from first_pick p
    join games g using (appid)
    left join lateral (
      select array_agg(t.name order by gt.score desc nulls last, gt.weight desc) as top_tags
      from (
        select tag_id, score, weight from game_tags
        where appid = g.appid
        order by score desc nulls last, weight desc
        limit 3
      ) gt
      join tags t on t.id = gt.tag_id
      where t.name is not null
    ) tags on true
    order by p.slot, g.popularity_rank
  `);
  return rows.map(toCard);
}

/**
 * Real games that exercise every part of the card design: each rarity tier, a free game,
 * a deep discount and the longest title in the catalog. Used by the /design page.
 */
export function getSpecimenCards(): Promise<CardData[]> {
  // One game from each rarity band (ADR 0019: rarity = rank by review count), plus a free
  // game, a deep discount and the longest well-known title.
  return cardsFor(sql`
    with listed as (
      select g.*, g.popularity_rank::float / count(*) over () as share
      from games g where g.delisted_at is null
    )
    (select appid, 1 as slot from listed where share > 0.92 and review_score >= 8 order by popularity_rank limit 1)
    union all (select appid, 2 from listed where share > 0.75 and share <= 0.92 and review_score >= 8 order by popularity_rank limit 1)
    union all (select appid, 3 from listed where share > 0.5 and share <= 0.75 order by popularity_rank limit 1)
    union all (select appid, 4 from listed where share > 0.25 and share <= 0.5 order by popularity_rank limit 1)
    union all (select appid, 5 from listed where share <= 0.25 order by popularity_rank limit 1)
    union all (select appid, 6 from listed where discount_pct >= 50 order by popularity_rank limit 1)
    union all (select appid, 7 from listed where is_free order by popularity_rank limit 1)
    union all (select appid, 8 from listed where popularity_rank <= 1500 order by length(name) desc, popularity_rank limit 1)
  `);
}
