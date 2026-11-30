import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import type { CatalogGame } from "@/lib/catalog/normalize";
import { diffGameTags, type GameTag } from "@/lib/catalog/tags";
import { games, gameTags, ingestState, tags } from "@/lib/db/schema";
import type { SteamTag } from "@/lib/steam/schemas";

/**
 * Every database write the pipeline makes. The rule throughout: **only write what changed**.
 * That keeps re-runs idempotent (a second run reports 0 updates), keeps `updated_at`
 * meaningful, and avoids needless writes on Neon's free tier.
 */

type Db = NodePgDatabase;

// Columns that hold Steam's data. If none of these differ, an upsert leaves the row alone.
const DATA_COLUMNS = [
  "name",
  "short_description",
  "header_image",
  "capsule_image",
  "is_free",
  "price_cents",
  "original_price_cents",
  "discount_pct",
  "review_count",
  "review_pct",
  "review_score",
  "review_label",
  "released_at",
  "content_descriptor_ids",
  "developers",
  "publishers",
  "delisted_at",
] as const;

const tableColumns = sql.raw(DATA_COLUMNS.map((c) => `"games"."${c}"`).join(", "));
const excludedColumns = sql.raw(DATA_COLUMNS.map((c) => `excluded."${c}"`).join(", "));
const fromExcluded = (column: (typeof DATA_COLUMNS)[number]) => sql.raw(`excluded."${column}"`);

export interface UpsertCounts {
  inserted: number;
  updated: number;
}

/** Insert new games, update changed ones, and skip identical ones. */
export async function upsertGames(db: Db, rows: CatalogGame[]): Promise<UpsertCounts> {
  if (rows.length === 0) return { inserted: 0, updated: 0 };

  const written = await db
    .insert(games)
    .values(rows.map(({ tags: _tags, ...game }) => ({ ...game, delistedAt: null })))
    .onConflictDoUpdate({
      target: games.appid,
      set: {
        name: fromExcluded("name"),
        shortDescription: fromExcluded("short_description"),
        headerImage: fromExcluded("header_image"),
        capsuleImage: fromExcluded("capsule_image"),
        isFree: fromExcluded("is_free"),
        priceCents: fromExcluded("price_cents"),
        originalPriceCents: fromExcluded("original_price_cents"),
        discountPct: fromExcluded("discount_pct"),
        reviewCount: fromExcluded("review_count"),
        reviewPct: fromExcluded("review_pct"),
        reviewScore: fromExcluded("review_score"),
        reviewLabel: fromExcluded("review_label"),
        releasedAt: fromExcluded("released_at"),
        contentDescriptorIds: fromExcluded("content_descriptor_ids"),
        developers: fromExcluded("developers"),
        publishers: fromExcluded("publishers"),
        delistedAt: sql`null`,
        updatedAt: sql`now()`,
      },
      // The heart of idempotency: rows whose data is identical are not touched at all.
      setWhere: sql`(${tableColumns}) is distinct from (${excludedColumns})`,
    })
    // Postgres sets xmax = 0 on freshly inserted rows; updated rows have a non-zero xmax.
    .returning({ inserted: sql<boolean>`(xmax = 0)` });

  const inserted = written.filter((r) => r.inserted).length;
  return { inserted, updated: written.length - inserted };
}

/** Bring each game's tags in line with Steam, writing only the differences. */
export async function syncGameTags(db: Db, rows: CatalogGame[]): Promise<number> {
  if (rows.length === 0) return 0;
  const appids = rows.map((g) => g.appid);
  const desired: GameTag[] = rows.flatMap((g) =>
    g.tags.map((t) => ({ appid: g.appid, tagId: t.tagId, weight: t.weight })),
  );

  // Tags Steam's tag list doesn't name still need a row before game_tags can point at them.
  const tagIds = [...new Set(desired.map((t) => t.tagId))];
  await db
    .insert(tags)
    .values(tagIds.map((id) => ({ id })))
    .onConflictDoNothing();

  const existing = await db
    .select({ appid: gameTags.appid, tagId: gameTags.tagId, weight: gameTags.weight })
    .from(gameTags)
    .where(inArray(gameTags.appid, appids));

  const { upsert, remove } = diffGameTags(existing, desired);
  if (remove.length > 0) {
    await db.delete(gameTags).where(
      sql`(${gameTags.appid}, ${gameTags.tagId}) in (${sql.join(
        remove.map((r) => sql`(${r.appid}, ${r.tagId})`),
        sql`, `,
      )})`,
    );
  }
  if (upsert.length > 0) {
    await db
      .insert(gameTags)
      .values(upsert)
      .onConflictDoUpdate({
        target: [gameTags.appid, gameTags.tagId],
        set: { weight: sql.raw(`excluded."weight"`) },
      });
  }
  return upsert.length + remove.length;
}

/** Mark catalog games that no longer qualify. Returns how many were newly delisted. */
export async function delistGames(db: Db, appids: number[]): Promise<number> {
  if (appids.length === 0) return 0;
  const result = await db
    .update(games)
    .set({ delistedAt: sql`now()`, updatedAt: sql`now()` })
    .where(and(inArray(games.appid, appids), isNull(games.delistedAt)))
    .returning({ appid: games.appid });
  return result.length;
}

/** Store Steam's tag names (only rows whose name changed are written). */
export async function upsertTagNames(db: Db, steamTags: SteamTag[]): Promise<void> {
  if (steamTags.length === 0) return;
  await db
    .insert(tags)
    .values(steamTags.map((t) => ({ id: t.tagid, name: t.name })))
    .onConflictDoUpdate({
      target: tags.id,
      set: { name: sql.raw(`excluded."name"`) },
      setWhere: sql`${tags.name} is distinct from excluded."name"`,
    });
}

/** All listed games' IDs (for nightly refreshes and for spotting removed apps). */
export async function listedAppIds(db: Db): Promise<number[]> {
  const rows = await db.select({ appid: games.appid }).from(games).where(isNull(games.delistedAt));
  return rows.map((r) => r.appid);
}

/**
 * Recompute everything derived from the raw data, writing only values that changed:
 * 1. each tag's game count and IDF (how distinctive it is; see ADR 0006),
 * 2. each game-tag score: weight / the game's top weight x IDF, scaled to unit length,
 * 3. each game's popularity rank by review count (1 = most reviewed).
 */
export async function deriveScores(db: Db): Promise<void> {
  await db.execute(sql`
    with listed as (select appid from games where delisted_at is null),
    counts as (
      select gt.tag_id, count(*)::int as n
      from game_tags gt join listed using (appid)
      group by gt.tag_id
    ),
    total as (select count(*)::float as n from listed),
    next as (
      select t.id,
             coalesce(c.n, 0) as game_count,
             case when c.n > 0 then ln((select n from total) / c.n) end as idf
      from tags t left join counts c on c.tag_id = t.id
    )
    update tags t
    set game_count = next.game_count, idf = next.idf
    from next
    where t.id = next.id
      and (t.game_count, t.idf) is distinct from (next.game_count, next.idf)
  `);

  await db.execute(sql`
    with raw as (
      select gt.appid, gt.tag_id,
             gt.weight::float / nullif(max(gt.weight) over (partition by gt.appid), 0)
               * coalesce(t.idf, 0) as value
      from game_tags gt join tags t on t.id = gt.tag_id
    ),
    norms as (
      select appid, sqrt(sum(value * value)) as norm from raw group by appid
    ),
    next as (
      select raw.appid, raw.tag_id, raw.value / nullif(norms.norm, 0) as score
      from raw join norms using (appid)
    )
    update game_tags gt
    set score = next.score
    from next
    where gt.appid = next.appid and gt.tag_id = next.tag_id
      and gt.score is distinct from next.score
  `);

  await db.execute(sql`
    with ranked as (
      select appid,
             case when delisted_at is null
                  then row_number() over (partition by (delisted_at is null)
                                          order by review_count desc, appid)
             end as rank
      from games
    )
    update games g
    set popularity_rank = ranked.rank
    from ranked
    where g.appid = ranked.appid
      and g.popularity_rank is distinct from ranked.rank
  `);
}

export async function readState<T>(db: Db, key: string): Promise<T | undefined> {
  const rows = await db.select().from(ingestState).where(eq(ingestState.key, key));
  return rows[0]?.value as T | undefined;
}

export async function writeState(db: Db, key: string, value: unknown): Promise<void> {
  await db
    .insert(ingestState)
    .values({ key, value })
    .onConflictDoUpdate({ target: ingestState.key, set: { value, updatedAt: sql`now()` } });
}
