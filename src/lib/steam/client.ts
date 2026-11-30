import { steamGetJson } from "@/lib/steam/http";
import {
  appDetailsResponseSchema,
  appListResponseSchema,
  getItemsResponseSchema,
  newsResponseSchema,
  storeItemSchema,
  tagListResponseSchema,
  type AppDetailsData,
  type AppListEntry,
  type StoreItem,
  type SteamTag,
} from "@/lib/steam/schemas";

const API = "https://api.steampowered.com";

/** 250 worked in the spike and 500 failed (URL too long); 200 leaves headroom. */
export const GET_ITEMS_BATCH_SIZE = 200;

export interface StoreItemsResult {
  items: StoreItem[];
  /** IDs whose item didn't match our schema. Reported, not fatal. */
  invalidIds: number[];
}

/** Everything a card needs, for up to GET_ITEMS_BATCH_SIZE games, in one call. */
export async function fetchStoreItems(appids: number[]): Promise<StoreItemsResult> {
  if (appids.length > GET_ITEMS_BATCH_SIZE) {
    throw new Error(`fetchStoreItems: at most ${GET_ITEMS_BATCH_SIZE} IDs per call`);
  }
  const input = {
    ids: appids.map((appid) => ({ appid })),
    context: { language: "english", country_code: "US" },
    data_request: {
      include_basic_info: true,
      include_assets: true,
      include_release: true,
      include_reviews: true,
      include_tag_count: 20,
    },
  };
  const url = `${API}/IStoreBrowseService/GetItems/v1/?input_json=${encodeURIComponent(JSON.stringify(input))}`;
  const body = await steamGetJson(url, getItemsResponseSchema, {
    label: `GetItems (${appids.length} apps)`,
  });

  const items: StoreItem[] = [];
  const invalidIds: number[] = [];
  for (const raw of body.response.store_items) {
    const parsed = storeItemSchema.safeParse(raw);
    if (parsed.success) items.push(parsed.data);
    else invalidIds.push(Number((raw as { id?: unknown })?.id) || 0);
  }
  return { items, invalidIds };
}

/** All of Steam's tag names (about 450). No key needed. */
export async function fetchTagList(): Promise<SteamTag[]> {
  const body = await steamGetJson(
    `${API}/IStoreService/GetTagList/v1/?language=english`,
    tagListResponseSchema,
    { label: "GetTagList" },
  );
  return body.response.tags;
}

export interface AppListOptions {
  apiKey: string;
  /** Only apps changed since this time (for nightly runs). */
  modifiedSince?: Date;
  pageSize?: number;
}

/** Every game's ID, page by page. Needs the API key. */
export async function* iterateAppList({
  apiKey,
  modifiedSince,
  // 50,000 per page is allowed, but those pages are ~5 MB and one stalled for minutes in
  // testing. 10,000 (~1 MB) keeps each request comfortably inside its timeout.
  pageSize = 10_000,
}: AppListOptions): AsyncGenerator<AppListEntry[]> {
  let lastAppId: number | undefined;
  for (let page = 1; ; page++) {
    const params = new URLSearchParams({
      key: apiKey,
      include_games: "true",
      max_results: String(pageSize),
    });
    if (lastAppId) params.set("last_appid", String(lastAppId));
    if (modifiedSince) {
      params.set("if_modified_since", String(Math.floor(modifiedSince.getTime() / 1000)));
    }

    const body = await steamGetJson(
      `${API}/IStoreService/GetAppList/v1/?${params}`,
      appListResponseSchema,
      { label: `GetAppList (page ${page})`, timeoutMs: 60_000 },
    );
    const { apps, have_more_results: hasMore, last_appid } = body.response;
    if (apps.length > 0) yield apps;
    if (!hasMore || !last_appid) return;
    lastAppId = last_appid;
  }
}

// ── On-demand calls for the card's back (ADRs 0016, 0020) ─────────────────────────────────
// A person is waiting on these, so: few retries and a short timeout. If Steam is slow,
// the sheet shows what we already have rather than hanging.
const ON_DEMAND = { maxAttempts: 2, timeoutMs: 8_000 };

export interface RequirementsHtml {
  minimum?: string;
  recommended?: string;
}

/**
 * The store page data the card's back uses: system requirements, screenshots and
 * trailers, all from one appdetails call. Null if Steam has no store data for the app.
 */
export async function fetchStoreDetails(appid: number): Promise<AppDetailsData | null> {
  const body = await steamGetJson(
    `https://store.steampowered.com/api/appdetails?appids=${appid}&cc=us&l=english`,
    appDetailsResponseSchema,
    { label: `appdetails (${appid})`, ...ON_DEMAND },
  );
  return body[String(appid)]?.data ?? null;
}

/** The requirements part of a store details response, or null when the game lists none. */
export function requirementsHtml(data: AppDetailsData | null): RequirementsHtml | null {
  const requirements = data?.pc_requirements;
  if (!requirements || Array.isArray(requirements)) return null;
  return requirements.minimum || requirements.recommended ? requirements : null;
}

export interface PatchNote {
  title: string;
  url: string | null;
  date: Date;
}

/** The newest news post the developer tagged as patch notes, or null if there is none. */
export async function fetchLatestPatchNote(appid: number): Promise<PatchNote | null> {
  const body = await steamGetJson(
    `${API}/ISteamNews/GetNewsForApp/v2/?appid=${appid}&count=5&tags=patchnotes&maxlength=1`,
    newsResponseSchema,
    { label: `news (${appid})`, ...ON_DEMAND },
  );
  const newest = (body.appnews?.newsitems ?? [])
    .filter((item) => item.tags?.includes("patchnotes"))
    .sort((a, b) => b.date - a.date)[0];
  return newest
    ? { title: newest.title, url: newest.url ?? null, date: new Date(newest.date * 1000) }
    : null;
}
