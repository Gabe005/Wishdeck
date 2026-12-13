/**
 * Work out the Gamer Type of each account signed in through Steam and print the card, the
 * stats behind it and the closest runners-up: the worked example in
 * docs/build-guide/05-gamer-type.md comes from this.
 *
 *   pnpm type:sample
 *
 * Read-only: nothing is stored (the import and the /me page do that).
 */
import { existsSync } from "node:fs";
import { sql } from "drizzle-orm";
import { closeDb, getDb } from "@/lib/db";
import { closestTypes, describe, pct } from "@/lib/gamer-type/copy";
import { gamerTypeOf } from "@/lib/gamer-type/engine";
import { loadGamerInput } from "@/lib/gamer-type/store";

async function main() {
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
  const db = getDb();
  const { rows: people } = await db.execute<{ id: string; name: string | null }>(
    sql`select id, persona_name as name from users where steam_id is not null order by created_at`,
  );

  for (const person of people) {
    const type = gamerTypeOf(await loadGamerInput(db, person.id));
    console.log(`\n${person.name ?? person.id}`);
    if (!type) {
      console.log("  Not enough to go on: under 10 hours readable and under 30 swipes.");
      continue;
    }
    const d = describe(type);
    const f = type.features;
    console.log(`  ${d.name}${d.provisional ? " (provisional)" : ""}: ${d.tagline}`);
    console.log(`  ${d.body}`);
    if (d.modifier) console.log(`  + ${d.modifier.name}: ${d.modifier.line}`);
    console.log(`  Card: ${d.stats.map((s) => `${s.value} ${s.label}`).join(" · ")}`);
    console.log(`  Top tags: ${f.topTags.map((t) => `${t.name} ${pct(t.share)}`).join(", ")}`);
    const groups = Object.entries(f.groups)
      .filter(([, share]) => share > 0)
      .sort((a, b) => b[1] - a[1])
      .map(([g, share]) => `${g} ${pct(share)}`);
    console.log(`  Groups: ${groups.join(", ")}`);
    console.log(
      `  Closest: ${closestTypes(type, 5)
        .map((c) => `${c.name} ${c.match}`)
        .join(", ")}`,
    );
    if (f.source === "library") console.log(`  Tag coverage: ${pct(f.coverage)} of hours`);
  }
  await closeDb();
}

main().catch(async (error: unknown) => {
  console.error(error);
  await closeDb();
  process.exitCode = 1;
});
