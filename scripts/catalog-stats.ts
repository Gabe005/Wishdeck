/**
 * Prints catalog health and checks Milestone 1's "done when" conditions against the database.
 *
 *   pnpm catalog:stats
 */
import { existsSync } from "node:fs";
import { sql } from "drizzle-orm";
import { closeDb, getDb } from "@/lib/db";

async function main() {
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
  const db = getDb();

  const [summary] = (
    await db.execute<{
      listed: number;
      delisted: number;
      min_tags: number | null;
      missing_art: number;
      missing_price: number;
      missing_reviews: number;
      free: number;
      discounted: number;
      named_tags: number;
      scored_rows: number;
    }>(sql`
      with per_game as (
        select g.appid, count(gt.tag_id)::int as tag_count
        from games g left join game_tags gt using (appid)
        where g.delisted_at is null
        group by g.appid
      )
      select
        (select count(*) from games where delisted_at is null)::int as listed,
        (select count(*) from games where delisted_at is not null)::int as delisted,
        (select min(tag_count) from per_game)::int as min_tags,
        (select count(*) from games where delisted_at is null and header_image = '')::int as missing_art,
        (select count(*) from games where delisted_at is null and not is_free and price_cents is null)::int as missing_price,
        (select count(*) from games where delisted_at is null and review_count = 0)::int as missing_reviews,
        (select count(*) from games where delisted_at is null and is_free)::int as free,
        (select count(*) from games where delisted_at is null and discount_pct > 0)::int as discounted,
        (select count(*) from tags where name is not null and game_count > 0)::int as named_tags,
        (select count(*) from game_tags where score is not null)::int as scored_rows
    `)
  ).rows;

  const { rows: rarity } = await db.execute<{ review_label: string; games: number }>(sql`
    select review_label, count(*)::int as games
    from games where delisted_at is null
    group by review_label order by min(review_score) desc
  `);
  const { rows: topTags } = await db.execute<{ name: string; game_count: number; idf: number }>(sql`
    select name, game_count, round(idf::numeric, 2)::float as idf
    from tags where game_count > 0 order by game_count desc limit 8
  `);
  const { rows: state } = await db.execute<{ key: string; value: unknown }>(
    sql`select key, value from ingest_state order by key`,
  );

  const s = summary!;
  const check = (ok: boolean, label: string) => console.log(`  ${ok ? "✓" : "✗"} ${label}`);

  console.log("\nCatalog");
  console.log(
    `  ${s.listed.toLocaleString()} listed games (${s.delisted} delisted), ${s.free} free, ${s.discounted} on sale`,
  );
  console.log(
    `  ${s.named_tags} tags in use, ${s.scored_rows.toLocaleString()} scored game-tag rows`,
  );

  console.log("\nMilestone 1 checks");
  check(s.listed >= 5000, `at least 5,000 games (${s.listed.toLocaleString()})`);
  check((s.min_tags ?? 0) >= 5, `every game has at least 5 tags (minimum: ${s.min_tags ?? 0})`);
  check(s.missing_art === 0, `every game has a banner (${s.missing_art} missing)`);
  check(s.missing_price === 0, `every game has a price or is free (${s.missing_price} missing)`);
  check(s.missing_reviews === 0, `every game has a review summary (${s.missing_reviews} missing)`);

  console.log("\nGames per review rating (the card's rarity tier)");
  for (const r of rarity) console.log(`  ${r.review_label.padEnd(26)} ${r.games.toLocaleString()}`);

  console.log("\nMost common tags (common tags get a low IDF, so they count for less)");
  for (const t of topTags)
    console.log(`  ${t.name.padEnd(20)} ${String(t.game_count).padStart(6)} games   idf ${t.idf}`);

  console.log("\nPipeline state");
  for (const row of state) console.log(`  ${row.key}: ${JSON.stringify(row.value)}`);
  console.log();
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => closeDb());
