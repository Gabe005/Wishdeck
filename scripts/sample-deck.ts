/**
 * Deal one hand for each account signed in through Steam and print why each card was
 * dealt, then show every number behind the first matched card: the worked example in
 * docs/build-guide/04-recommender.md comes from this.
 *
 *   pnpm deck:sample
 *
 * Read-only, and seeded: the same database gives the same hand.
 */
import { existsSync } from "node:fs";
import { sql } from "drizzle-orm";
import { reasonParts } from "@/lib/cards/card";
import { closeDb, getDb } from "@/lib/db";
import { loadCatalog } from "@/lib/recommender/catalog";
import { deal } from "@/lib/recommender/deal";
import { seededRandom } from "@/lib/recommender/math";
import { POPULARITY_WEIGHT, QUALITY_WEIGHT, similarity } from "@/lib/recommender/rank";
import { loadSignals } from "@/lib/recommender/signals";
import { buildTaste, norm } from "@/lib/recommender/taste";

async function main() {
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
  const db = getDb();
  const catalog = await loadCatalog(db);
  const { rows: names } = await db.execute<{ appid: number; name: string }>(
    sql`select appid, name from games`,
  );
  const nameOf = new Map(names.map((r) => [r.appid, r.name]));
  const { rows: people } = await db.execute<{ id: string; name: string | null }>(
    sql`select id, persona_name as name from users where steam_id is not null order by created_at`,
  );

  for (const person of people) {
    const { signals, exclude } = await loadSignals(db, person.id);
    const taste = buildTaste(catalog, signals);
    const strongest = [...taste.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
    console.log(`\n${person.name ?? person.id}`);
    console.log(
      `  Strongest tags: ${strongest.map(([t, w]) => `${catalog.tagNames.get(t)} ${w.toFixed(1)}`).join(", ")}`,
    );

    const hand = deal({ catalog, taste, exclude, limit: 10, random: seededRandom(2026) });
    for (const pick of hand) {
      const reason = reasonParts(pick.reason);
      console.log(
        `  ${(nameOf.get(pick.appid) ?? String(pick.appid)).slice(0, 38).padEnd(40)}${reason ? `${reason.lead} ${reason.tags}` : "(random)"}`,
      );
    }

    const example = hand.find((p) => p.reason?.kind === "match");
    if (!example) continue;
    const game = catalog.byAppid.get(example.appid)!;
    const tasteNorm = norm(taste);
    const mostReviews = Math.log1p(Math.max(...catalog.games.map((g) => g.reviewCount)));
    const sim = similarity(taste, tasteNorm, game);
    const quality = 1 - QUALITY_WEIGHT + QUALITY_WEIGHT * game.quality;
    const popularity = (Math.log1p(game.reviewCount) / mostReviews) ** POPULARITY_WEIGHT;
    console.log(`\n  Worked example: ${nameOf.get(game.appid)}`);
    console.log(`  |u| = ${tasteNorm.toFixed(2)}`);
    const shared = game.tagIds
      .map((id, i) => ({
        name: catalog.tagNames.get(id) ?? `#${id}`,
        g: game.scores[i]!,
        u: taste.get(id) ?? 0,
      }))
      .sort((a, b) => b.u * b.g - a.u * a.g)
      .slice(0, 6);
    for (const t of shared) {
      console.log(
        `    ${t.name.padEnd(28)} game ${t.g.toFixed(3)} x yours ${t.u.toFixed(2).padStart(6)} = ${(t.u * t.g).toFixed(3)}`,
      );
    }
    console.log(`  cos(u, g)  = ${sim.toFixed(3)}`);
    console.log(
      `  quality    = 0.6 + 0.4 x ${game.quality.toFixed(3)} = ${quality.toFixed(3)}  (${game.reviewCount.toLocaleString()} reviews)`,
    );
    console.log(
      `  popularity = (ln(1 + ${game.reviewCount}) / ${mostReviews.toFixed(2)})^${POPULARITY_WEIGHT} = ${popularity.toFixed(3)}`,
    );
    console.log(`  score      = ${(sim * quality * popularity).toFixed(3)}`);
  }
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => closeDb());
