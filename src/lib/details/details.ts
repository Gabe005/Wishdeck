import { and, eq, isNull, sql } from "drizzle-orm";
import { pickMedia, type Media } from "@/lib/details/media";
import { pickRequirements, type Requirements } from "@/lib/details/requirements";
import { getDb } from "@/lib/db";
import { gameDetails, games } from "@/lib/db/schema";
import { fetchLatestPatchNote, fetchStoreDetails, requirementsHtml } from "@/lib/steam/client";

/**
 * Everything the swipe-up details sheet shows (ADRs 0016, 0017). Makers and release date
 * come from the catalog; specs, media and the latest patch are fetched from Steam on demand
 * and cached in game_details.
 */
export interface GameDetails {
  appid: number;
  name: string;
  developers: string[];
  publishers: string[];
  releasedAt: string | null;
  review: { label: string; pct: number; count: number };
  requirements: Requirements | null;
  media: Media;
  latestPatch: { title: string; url: string | null; date: string } | null;
  links: { store: string; reviews: string; steamClient: string };
  /** True when Steam couldn't be reached and some details may be missing or old. */
  partial: boolean;
}

const DAY = 24 * 60 * 60 * 1000;
/** Store data (specs + screenshots + trailers) changes now and then; patch dates often. */
export const STORE_TTL_MS = 7 * DAY;
export const PATCH_TTL_MS = 1 * DAY;

/** Whether a cached value needs fetching again. Never fetched counts as stale. */
export function isStale(fetchedAt: Date | null, ttlMs: number, now: number): boolean {
  return fetchedAt === null || now - fetchedAt.getTime() > ttlMs;
}

const NO_MEDIA: Media = { screenshots: [], trailers: [] };

export async function getGameDetails(appid: number): Promise<GameDetails | null> {
  const db = getDb();
  const [row] = await db
    .select({
      name: games.name,
      developers: games.developers,
      publishers: games.publishers,
      releasedAt: games.releasedAt,
      reviewLabel: games.reviewLabel,
      reviewPct: games.reviewPct,
      reviewCount: games.reviewCount,
      requirements: gameDetails.requirements,
      media: gameDetails.media,
      storeFetchedAt: gameDetails.requirementsFetchedAt,
      latestPatchAt: gameDetails.latestPatchAt,
      latestPatchTitle: gameDetails.latestPatchTitle,
      latestPatchUrl: gameDetails.latestPatchUrl,
      patchFetchedAt: gameDetails.patchFetchedAt,
    })
    .from(games)
    .leftJoin(gameDetails, eq(gameDetails.appid, games.appid))
    .where(and(eq(games.appid, appid), isNull(games.delistedAt)));
  if (!row) return null;

  const now = Date.now();
  // Rows cached before media existed have media = null: fetch those again too.
  const refreshStore = isStale(row.storeFetchedAt, STORE_TTL_MS, now) || row.media === null;
  const refreshPatch = isStale(row.patchFetchedAt, PATCH_TTL_MS, now);

  // Both Steam calls run at the same time (different hosts); either may fail independently.
  const [storeResult, patchResult] = await Promise.allSettled([
    refreshStore ? fetchStoreDetails(appid) : Promise.resolve(undefined),
    refreshPatch ? fetchLatestPatchNote(appid) : Promise.resolve(undefined),
  ]);

  let requirements = row.requirements ?? null;
  let media = row.media ?? NO_MEDIA;
  let patch =
    row.latestPatchAt && row.latestPatchTitle
      ? { title: row.latestPatchTitle, url: row.latestPatchUrl, date: row.latestPatchAt }
      : null;
  const updates: Partial<typeof gameDetails.$inferInsert> = {};
  const fetchedAt = new Date(now);

  if (refreshStore && storeResult.status === "fulfilled") {
    const data = storeResult.value ?? null;
    requirements = pickRequirements(requirementsHtml(data));
    media = pickMedia(data);
    updates.requirements = requirements;
    updates.media = media;
    updates.requirementsFetchedAt = fetchedAt;
  }
  if (refreshPatch && patchResult.status === "fulfilled") {
    patch = patchResult.value ?? null;
    updates.latestPatchAt = patch?.date ?? null;
    updates.latestPatchTitle = patch?.title ?? null;
    updates.latestPatchUrl = patch?.url ?? null;
    updates.patchFetchedAt = fetchedAt;
  }
  if (Object.keys(updates).length > 0) {
    await db
      .insert(gameDetails)
      .values({ appid, ...updates })
      .onConflictDoUpdate({
        target: gameDetails.appid,
        set: { ...updates, appid: sql`excluded.appid` },
      });
  }

  for (const result of [storeResult, patchResult]) {
    if (result.status === "rejected") {
      console.warn(`[details] Steam fetch failed for ${appid}:`, String(result.reason));
    }
  }

  return {
    appid,
    name: row.name,
    developers: row.developers,
    publishers: row.publishers,
    releasedAt: row.releasedAt?.toISOString() ?? null,
    review: { label: row.reviewLabel, pct: row.reviewPct, count: row.reviewCount },
    requirements,
    media,
    latestPatch: patch
      ? { title: patch.title, url: patch.url, date: patch.date.toISOString() }
      : null,
    links: {
      store: `https://store.steampowered.com/app/${appid}/`,
      reviews: `https://store.steampowered.com/app/${appid}/#app_reviews_hash`,
      steamClient: `steam://store/${appid}`,
    },
    partial: storeResult.status === "rejected" || patchResult.status === "rejected",
  };
}
