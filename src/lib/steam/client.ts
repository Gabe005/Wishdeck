import { steamGetJson } from "@/lib/steam/http";
import {
  appListResponseSchema,
  getItemsResponseSchema,
  storeItemSchema,
  tagListResponseSchema,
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
