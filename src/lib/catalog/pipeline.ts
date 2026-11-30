import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import {
  DEFAULT_RULES,
  toCatalogGame,
  type CatalogGame,
  type CatalogRules,
  type Rejection,
} from "@/lib/catalog/normalize";
import {
  delistGames,
  deriveScores,
  listedAppIds,
  readState,
  syncGameTags,
  upsertGames,
  upsertTagNames,
  writeState,
} from "@/lib/catalog/store";
import {
  fetchStoreItems,
  fetchTagList,
  GET_ITEMS_BATCH_SIZE,
  iterateAppList,
} from "@/lib/steam/client";

/**
 * The catalog pipeline (ADR 0014):
 *
 *   Steam app list -> GetItems in batches of 200 -> catalog rules -> upsert -> derive scores
 *
 * - `runFullScan` walks every game on Steam. It saves a cursor after each batch, so a run
 *   that's killed picks up where it stopped.
 * - `runNightly` refreshes only what changed: apps Steam modified since the last run, plus
 *   prices and reviews for every game already in the catalog.
 */

type Db = NodePgDatabase;

export interface PipelineOptions {
  db: Db;
  apiKey: string;
  rules?: CatalogRules;
  /** Stop after this many batches (for trying things out). The run stays resumable. */
  maxBatches?: number;
  log?: (line: string) => void;
}

interface FullScanState {
  startedAt: string;
  /** Highest app ID already processed in this scan; null once the scan completes. */
  cursor: number | null;
  completedAt?: string;
}

interface NightlyState {
  lastStartedAt: string;
  completedAt: string;
}

/** Review-count thresholds reported in the summary, to help tune `minReviews`. */
export const REVIEW_BUCKETS = [100, 250, 500, 1000, 2000, 5000, 10_000] as const;

export class RunStats {
  appsChecked = 0;
  batches = 0;
  inserted = 0;
  updated = 0;
  delisted = 0;
  tagChanges = 0;
  invalidItems = 0;
  rejections: Partial<Record<Rejection, number>> = {};
  /** For games passing every rule except the review threshold: how many have >= N reviews. */
  reviewsAtLeast: Record<number, number> = Object.fromEntries(REVIEW_BUCKETS.map((b) => [b, 0]));
  completed = false;

  reject(reason: Rejection) {
    this.rejections[reason] = (this.rejections[reason] ?? 0) + 1;
  }

  countReviews(reviewCount: number) {
    for (const bucket of REVIEW_BUCKETS) if (reviewCount >= bucket) this.reviewsAtLeast[bucket]!++;
  }
}

const chunk = <T>(list: T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(list.length / size) }, (_, i) =>
    list.slice(i * size, (i + 1) * size),
  );

/** Fetch one batch from Steam, apply the rules, and write the results. */
async function processBatch(
  db: Db,
  appids: number[],
  rules: CatalogRules,
  stats: RunStats,
  listed: Set<number>,
) {
  const { items, invalidIds } = await fetchStoreItems(appids);
  stats.invalidItems += invalidIds.length;
  // A few odd items are tolerable; many means Steam changed its format. Stop and look.
  if (invalidIds.length > appids.length * 0.1) {
    throw new Error(
      `${invalidIds.length} of ${appids.length} items didn't match the schema (e.g. app ${invalidIds[0]}). ` +
        "Steam may have changed GetItems; see docs/steam-api.md.",
    );
  }

  const accepted: CatalogGame[] = [];
  const rejected: number[] = [];
  const returned = new Set(items.map((item) => item.id));

  for (const item of items) {
    const result = toCatalogGame(item, rules);
    if (result.ok) {
      accepted.push(result.game);
      stats.countReviews(result.game.reviewCount);
    } else {
      stats.reject(result.reason);
      rejected.push(item.id);
      if (result.reason === "too-few-reviews" && result.reviewCount !== undefined) {
        stats.countReviews(result.reviewCount);
      }
    }
  }
  for (const id of appids) {
    if (!returned.has(id) && !invalidIds.includes(id)) {
      stats.reject("not-found");
      rejected.push(id);
    }
  }

  const counts = await upsertGames(db, accepted);
  stats.inserted += counts.inserted;
  stats.updated += counts.updated;
  stats.tagChanges += await syncGameTags(db, accepted);

  // Catalog games that stopped qualifying (hidden, removed...) are marked, not deleted.
  const toDelist = rejected.filter((id) => listed.has(id));
  if (toDelist.length > 0) stats.delisted += await delistGames(db, toDelist);
  for (const game of accepted) listed.add(game.appid);
  for (const id of toDelist) listed.delete(id);

  stats.appsChecked += appids.length;
  stats.batches++;
}

async function collectAppIds(apiKey: string, modifiedSince?: Date): Promise<number[]> {
  const ids: number[] = [];
  for await (const page of iterateAppList({ apiKey, modifiedSince })) {
    for (const app of page) ids.push(app.appid);
  }
  return [...new Set(ids)].sort((a, b) => a - b);
}

function progressLine(stats: RunStats, done: number, total: number, startedMs: number): string {
  const elapsedMin = (Date.now() - startedMs) / 60_000;
  const leftMin = done > 0 ? (elapsedMin / done) * (total - done) : 0;
  return (
    `batch ${done}/${total} · ${stats.appsChecked.toLocaleString()} apps checked · ` +
    `+${stats.inserted} new, ${stats.updated} updated, ${stats.delisted} delisted · ` +
    `${elapsedMin.toFixed(1)} min elapsed, ~${leftMin.toFixed(0)} min left`
  );
}

async function processAll(
  options: PipelineOptions,
  appids: number[],
  stats: RunStats,
  afterBatch?: (lastAppId: number) => Promise<void>,
): Promise<boolean> {
  const { db, rules = DEFAULT_RULES, maxBatches, log = console.log } = options;
  const listed = new Set(await listedAppIds(db));
  const batches = chunk(appids, GET_ITEMS_BATCH_SIZE);
  const startedMs = Date.now();

  for (const [index, batch] of batches.entries()) {
    await processBatch(db, batch, rules, stats, listed);
    await afterBatch?.(batch[batch.length - 1]!);
    const done = index + 1;
    if (done % 10 === 0 || done === batches.length) {
      log(progressLine(stats, done, batches.length, startedMs));
    }
    if (maxBatches && done >= maxBatches && done < batches.length) {
      log(`Stopping after ${done} batches (--max-batches). Run the same command again to resume.`);
      return false;
    }
  }
  return true;
}

export async function runFullScan(options: PipelineOptions): Promise<RunStats> {
  const { db, apiKey, log = console.log } = options;
  const stats = new RunStats();

  const previous = await readState<FullScanState>(db, "full_scan");
  const resuming = previous !== undefined && !previous.completedAt && previous.cursor !== null;
  const startedAt = resuming ? previous.startedAt : new Date().toISOString();
  const cursor = resuming ? (previous.cursor ?? 0) : 0;
  log(
    resuming
      ? `Resuming the full scan started ${startedAt}, after app ${cursor}.`
      : "Starting a full scan of Steam's games.",
  );
  if (!resuming)
    await writeState(db, "full_scan", { startedAt, cursor: 0 } satisfies FullScanState);

  await upsertTagNames(db, await fetchTagList());
  const allIds = await collectAppIds(apiKey);
  const todo = allIds.filter((id) => id > cursor);
  log(
    `Steam lists ${allIds.length.toLocaleString()} games; ${todo.length.toLocaleString()} to check.`,
  );

  const finished = await processAll(options, todo, stats, (lastAppId) =>
    writeState(db, "full_scan", { startedAt, cursor: lastAppId } satisfies FullScanState),
  );
  if (!finished) return stats;

  // Catalog games missing from Steam's list entirely were removed from the store.
  const inList = new Set(allIds);
  const vanished = (await listedAppIds(db)).filter((id) => !inList.has(id));
  stats.delisted += await delistGames(db, vanished);

  log("Deriving tag IDF, tag scores and popularity ranks...");
  await deriveScores(db);
  await writeState(db, "full_scan", {
    startedAt,
    cursor: null,
    completedAt: new Date().toISOString(),
  } satisfies FullScanState);
  stats.completed = true;
  return stats;
}

/** Refresh specific games by ID (no app list, so no API key needed). */
export async function runApps(
  options: Omit<PipelineOptions, "apiKey">,
  appids: number[],
): Promise<RunStats> {
  const { db, log = console.log } = options;
  const stats = new RunStats();
  await upsertTagNames(db, await fetchTagList());
  log(`Refreshing ${appids.length} specific app(s).`);
  const finished = await processAll({ ...options, apiKey: "" }, [...new Set(appids)], stats);
  if (!finished) return stats;
  await deriveScores(db);
  stats.completed = true;
  return stats;
}

export async function runNightly(options: PipelineOptions): Promise<RunStats> {
  const { db, apiKey, log = console.log } = options;

  const fullScan = await readState<FullScanState>(db, "full_scan");
  if (!fullScan?.completedAt) {
    log("No full scan has completed yet, so running (or resuming) one instead.");
    return runFullScan(options);
  }

  const stats = new RunStats();
  const startedAt = new Date();
  const previous = await readState<NightlyState>(db, "nightly");
  const since = new Date(previous?.lastStartedAt ?? fullScan.startedAt);

  await upsertTagNames(db, await fetchTagList());
  const changed = await collectAppIds(apiKey, since);
  const catalog = await listedAppIds(db);
  const ids = [...new Set([...changed, ...catalog])].sort((a, b) => a - b);
  log(
    `${changed.length.toLocaleString()} games changed on Steam since ${since.toISOString()}; ` +
      `refreshing those plus the ${catalog.length.toLocaleString()} catalog games (${ids.length.toLocaleString()} total).`,
  );

  // Nightly runs don't save a cursor: they're short, and simply re-running one is safe.
  const finished = await processAll(options, ids, stats);
  if (!finished) return stats;

  log("Deriving tag IDF, tag scores and popularity ranks...");
  await deriveScores(db);
  await writeState(db, "nightly", {
    lastStartedAt: startedAt.toISOString(),
    completedAt: new Date().toISOString(),
  } satisfies NightlyState);
  stats.completed = true;
  return stats;
}
