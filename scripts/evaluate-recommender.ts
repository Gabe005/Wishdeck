/**
 * The recommender's offline evaluation (ADRs 0006, 0032; docs/build-guide/04-recommender.md).
 * For every account signed in through Steam: hide part of their Steam wishlist (and, as a
 * second test, part of their played library), rank the catalog from the rest, and count
 * how many hidden games each method puts in its top 50.
 *
 *   pnpm eval:recommender
 *
 * Read-only: it changes nothing in the database. Results vary slightly with the random
 * split, so it runs several seeds and reports the total.
 */
import { existsSync } from "node:fs";
import { sql } from "drizzle-orm";
import { closeDb, getDb } from "@/lib/db";
import { loadCatalog } from "@/lib/recommender/catalog";
import { evaluate, RANKERS, type HeldOut } from "@/lib/recommender/evaluate";
import { seededRandom } from "@/lib/recommender/math";
import { isEligible } from "@/lib/recommender/rank";
import { loadSignals } from "@/lib/recommender/signals";

const AT = 50;
const SEEDS = [1, 2, 3, 4, 5];

async function main() {
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
  const db = getDb();
  const catalog = await loadCatalog(db);
  const eligible = catalog.games.filter((g) => isEligible(g, new Set())).length;
  const { rows: people } = await db.execute<{ id: string; name: string | null }>(sql`
    select id, persona_name as name from users where steam_id is not null order by created_at
  `);
  if (people.length === 0) {
    console.log("No accounts signed in through Steam yet: sign in once, then run this again.");
    return;
  }

  console.log(
    `Catalog: ${catalog.games.length.toLocaleString()} games, ${eligible.toLocaleString()} the deck can deal.`,
  );
  console.log(
    `Picking ${AT} at random would find about ${((AT / eligible) * 100).toFixed(1)}% of hidden games.\n`,
  );

  for (const heldOut of ["wishlist", "library"] as HeldOut[]) {
    const totals = { hidden: 0, ineligible: 0, hits: {} as Record<string, number> };
    for (const person of people) {
      const { signals } = await loadSignals(db, person.id);
      const { rows } = await db.execute<{ appid: number }>(
        sql`select appid from owned_games where user_id = ${person.id}`,
      );
      for (const seed of SEEDS) {
        const r = evaluate({
          catalog,
          signals,
          owned: rows.map((o) => o.appid),
          heldOut,
          at: AT,
          random: seededRandom(seed),
        });
        totals.hidden += r.hidden;
        totals.ineligible += r.ineligible;
        for (const [name, hits] of Object.entries(r.hits)) {
          totals.hits[name] = (totals.hits[name] ?? 0) + hits;
        }
      }
    }

    const runs = SEEDS.length;
    console.log(
      `Hidden from the ${heldOut === "wishlist" ? "Steam wishlist" : "played library"}: ` +
        `${totals.hidden / runs} games across ${people.length} ${people.length === 1 ? "person" : "people"}` +
        (totals.ineligible
          ? ` (${totals.ineligible / runs} rated below Positive, which no method can deal)`
          : ""),
    );
    for (const [name, { label }] of Object.entries(RANKERS)) {
      const hits = totals.hits[name] ?? 0;
      const rate = totals.hidden ? (hits / totals.hidden) * 100 : 0;
      console.log(
        `  ${label.padEnd(30)} hit rate@${AT} ${rate.toFixed(1).padStart(5)}%   (${(hits / runs).toFixed(1)} found per run)`,
      );
    }
    console.log();
  }
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => closeDb());
