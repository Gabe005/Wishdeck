import { sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { getDb } from "@/lib/db";
import { qualityOf } from "@/lib/recommender/math";
import type { Catalog, GameVector } from "@/lib/recommender/types";

/**
 * The catalog's tag vectors, loaded once per server instance and kept in memory (ADR 0032).
 *
 * One row per game, with its tags packed into two arrays, so Postgres sends ~8,000 rows
 * instead of ~150,000. The query itself takes about 0.1 s on Neon; the rest of a cold load
 * is the network.
 *
 * The copy expires after CATALOG_TTL_MS so the nightly ingest (new games, new review
 * counts) reaches the deck the same day. While a fresh copy loads, the old one keeps
 * serving; nobody waits unless there is no copy at all.
 */
export const CATALOG_TTL_MS = 6 * 60 * 60 * 1000;

interface VectorRow extends Record<string, unknown> {
  appid: number;
  review_score: number;
  review_pct: number;
  review_count: number;
  popularity_rank: number | null;
  tag_ids: number[];
  scores: number[];
}

export async function loadCatalog(db: NodePgDatabase = getDb()): Promise<Catalog> {
  const [{ rows }, { rows: tagRows }] = await Promise.all([
    db.execute<VectorRow>(sql`
      select g.appid, g.review_score, g.review_pct, g.review_count, g.popularity_rank,
             array_agg(gt.tag_id) as tag_ids,
             array_agg(gt.score::real) as scores
      from games g
      join game_tags gt using (appid)
      where g.delisted_at is null and gt.score is not null
      group by g.appid
    `),
    db.execute<{ id: number; name: string }>(
      sql`select id, name from tags where name is not null and game_count > 0`,
    ),
  ]);

  const games: GameVector[] = rows.map((r) => ({
    appid: r.appid,
    tagIds: r.tag_ids,
    scores: r.scores.map(Number),
    quality: qualityOf(r.review_pct, r.review_count),
    reviewScore: r.review_score,
    reviewCount: r.review_count,
    popularityRank: r.popularity_rank,
  }));
  return {
    games,
    byAppid: new Map(games.map((g) => [g.appid, g])),
    tagNames: new Map(tagRows.map((t) => [t.id, t.name])),
  };
}

let current: { catalog: Catalog; loadedAt: number } | undefined;
let loading: Promise<Catalog> | undefined;

/** The in-memory catalog: loaded on first use, refreshed in the background when stale. */
export function getCatalog(now = Date.now()): Promise<Catalog> {
  if (current && now - current.loadedAt < CATALOG_TTL_MS) return Promise.resolve(current.catalog);
  loading ??= loadCatalog()
    .then((catalog) => {
      current = { catalog, loadedAt: Date.now() };
      return catalog;
    })
    .finally(() => {
      loading = undefined;
    });
  // Stale but present: serve the old copy now, the next request gets the new one.
  if (current) {
    loading.catch((error: unknown) =>
      console.warn(`Catalog refresh failed: ${error instanceof Error ? error.message : error}`),
    );
    return Promise.resolve(current.catalog);
  }
  return loading;
}
