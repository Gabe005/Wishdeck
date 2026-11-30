/**
 * Catalog ingestion command line. See docs/build-guide/01-steam-catalog.md.
 *
 *   pnpm ingest                 nightly refresh (runs/resumes a full scan if none has finished)
 *   pnpm ingest full            scan every game on Steam (resumes an interrupted scan)
 *   pnpm ingest apps 620 730    refresh specific games by app ID (no API key needed)
 *
 * Options:
 *   --max-batches N             stop after N batches of 200 (resumable), for trying things out
 *   --min-reviews N             override the catalog's review threshold
 */
import { existsSync } from "node:fs";
import { DEFAULT_RULES } from "@/lib/catalog/normalize";
import {
  REVIEW_BUCKETS,
  runApps,
  runFullScan,
  runNightly,
  type RunStats,
} from "@/lib/catalog/pipeline";
import { closeDb, getDb } from "@/lib/db";
import { getServerEnv } from "@/lib/env";

function parseArgs(argv: string[]) {
  const mode = argv[0] && !argv[0].startsWith("--") ? argv[0] : "nightly";
  if (mode !== "full" && mode !== "nightly" && mode !== "apps") {
    throw new Error(`Unknown mode "${mode}". Use "full", "nightly" or "apps".`);
  }
  const appids =
    mode === "apps"
      ? argv
          .slice(1)
          .filter((a) => /^\d+$/.test(a))
          .map(Number)
      : [];
  if (mode === "apps" && appids.length === 0)
    throw new Error("apps mode needs app IDs, e.g. `pnpm ingest apps 620 730`");
  const numberFlag = (name: string) => {
    const index = argv.indexOf(`--${name}`);
    if (index === -1) return undefined;
    const value = Number(argv[index + 1]);
    if (!Number.isInteger(value) || value <= 0)
      throw new Error(`--${name} needs a positive whole number`);
    return value;
  };
  return {
    mode,
    appids,
    maxBatches: numberFlag("max-batches"),
    minReviews: numberFlag("min-reviews"),
  };
}

function printSummary(stats: RunStats, minReviews: number) {
  const rejections = Object.entries(stats.rejections)
    .sort(([, a], [, b]) => b - a)
    .map(([reason, n]) => `${reason} ${n.toLocaleString()}`)
    .join(", ");
  const histogram = REVIEW_BUCKETS.map(
    (b) => `>=${b.toLocaleString()}: ${stats.reviewsAtLeast[b]!.toLocaleString()}`,
  ).join(" · ");

  console.log(`
── Summary ${stats.completed ? "(complete)" : "(stopped early: run again to resume)"}
  Apps checked     ${stats.appsChecked.toLocaleString()} in ${stats.batches} batches
  Games written    ${stats.inserted.toLocaleString()} new, ${stats.updated.toLocaleString()} updated, ${stats.delisted.toLocaleString()} delisted
  Tag rows changed ${stats.tagChanges.toLocaleString()}
  Left out         ${rejections || "none"}
  Odd items        ${stats.invalidItems}
  Review counts of otherwise-qualifying games (threshold now ${minReviews.toLocaleString()}):
    ${histogram}`);
}

async function main() {
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
  const { mode, appids, maxBatches, minReviews } = parseArgs(process.argv.slice(2));

  const env = getServerEnv();
  const rules = { ...DEFAULT_RULES, ...(minReviews ? { minReviews } : {}) };
  const base = { db: getDb(), rules, maxBatches };

  process.once("SIGINT", () => {
    console.log(
      "\nInterrupted. Progress up to the last finished batch is saved; run again to resume.",
    );
    process.exit(130);
  });

  const started = Date.now();
  let stats: RunStats;
  if (mode === "apps") {
    stats = await runApps(base, appids);
  } else {
    if (!env.STEAM_API_KEY) {
      throw new Error("STEAM_API_KEY is missing. Add it to .env.local (or the CI secrets).");
    }
    const options = { ...base, apiKey: env.STEAM_API_KEY };
    stats = mode === "full" ? await runFullScan(options) : await runNightly(options);
  }
  printSummary(stats, rules.minReviews);
  console.log(`  Took             ${((Date.now() - started) / 60_000).toFixed(1)} min\n`);
}

main()
  .catch((error: unknown) => {
    console.error(`\nIngestion failed: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  })
  .finally(() => closeDb());
