import type { StoreItem } from "@/lib/steam/schemas";

/**
 * Turning a raw Steam item into a catalog row, and deciding whether it belongs in the
 * catalog at all. Pure functions: no network, no database, so they're easy to test.
 */

export interface CatalogRules {
  /** Games need at least this many reviews. Tuned so the catalog lands at ~10-20k games. */
  minReviews: number;
  /** The recommender needs tags to work with. */
  minTags: number;
  /** Steam content descriptor IDs that keep a game out (see ADR 0018). */
  excludedDescriptorIds: readonly number[];
  /** Steam user tag IDs that keep a game out, wherever they appear in its tags (ADR 0018). */
  excludedTagIds: readonly number[];
}

export const DEFAULT_RULES: CatalogRules = {
  // Target: a catalog of 10-20k games (ADR 0014). The first full scan (2026-11-30) at
  // >=1,000 reviews gave 8,193 games; its counts put >=500 at ~12,400. (An earlier sample
  // said ~14k at 1,000, but its shuffle was biased; see build guide 01.)
  minReviews: 500,
  minTags: 5,
  // 3 = Adult Only Sexual Content, 4 = Frequent Nudity or Sexual Content. Descriptor 1
  // ("Some Nudity") is NOT excluded: The Witcher 3, Baldur's Gate 3 and Cyberpunk 2077 carry it.
  excludedDescriptorIds: [3, 4],
  // 9130 = "Hentai". It caught sexual games that Steam's descriptors missed (a hentai
  // game reached the deck in M2 testing) without touching any mainstream game checked.
  excludedTagIds: [9130],
};

export type Rejection =
  | "not-found"
  | "hidden"
  | "not-a-game"
  | "adult-only"
  | "too-few-tags"
  | "no-art"
  | "no-reviews"
  | "not-purchasable"
  | "too-few-reviews";

export interface CatalogGame {
  appid: number;
  name: string;
  shortDescription: string;
  headerImage: string;
  capsuleImage: string | null;
  isFree: boolean;
  priceCents: number | null;
  originalPriceCents: number | null;
  discountPct: number;
  reviewCount: number;
  reviewPct: number;
  reviewScore: number;
  reviewLabel: string;
  releasedAt: Date | null;
  contentDescriptorIds: number[];
  developers: string[];
  publishers: string[];
  tags: { tagId: number; weight: number }[];
}

const names = (list: { name: string }[] | undefined) => [
  ...new Set((list ?? []).map((entry) => entry.name.trim()).filter(Boolean)),
];

export type NormalizeResult =
  { ok: true; game: CatalogGame } | { ok: false; reason: Rejection; reviewCount?: number };

const ASSET_HOST = "https://shared.akamai.steamstatic.com/store_item_assets/";

/** "steam/apps/620/${FILENAME}?t=1" + "abc/header.jpg" -> full https URL. */
export function buildAssetUrl(assetUrlFormat: string, fileName: string): string {
  return ASSET_HOST + assetUrlFormat.replace("${FILENAME}", fileName);
}

const ENTITIES: Record<string, string> = {
  amp: "&",
  quot: '"',
  apos: "'",
  lt: "<",
  gt: ">",
  nbsp: " ",
};

/** Decode the few HTML entities Steam uses and collapse whitespace (including \r\n). */
export function cleanDescription(text: string): string {
  return text
    .replace(/&(#\d+|#x[\da-f]+|[a-z]+);/gi, (match, code: string) => {
      if (code.startsWith("#x") || code.startsWith("#X")) {
        return String.fromCodePoint(parseInt(code.slice(2), 16));
      }
      if (code.startsWith("#")) return String.fromCodePoint(parseInt(code.slice(1), 10));
      return ENTITIES[code.toLowerCase()] ?? match;
    })
    .replace(/\s+/g, " ")
    .trim();
}

/** Check every rule except the review threshold, and build the row. */
function normalize(item: StoreItem, rules: CatalogRules): NormalizeResult {
  if (item.success !== 1 || item.appid === 0) return { ok: false, reason: "not-found" };
  if (!item.visible || !item.name) return { ok: false, reason: "hidden" };
  if (item.type !== 0) return { ok: false, reason: "not-a-game" };

  const descriptors = item.content_descriptorids ?? [];
  if (descriptors.some((id) => rules.excludedDescriptorIds.includes(id))) {
    return { ok: false, reason: "adult-only" };
  }

  const tags = (item.tags ?? []).map((t) => ({ tagId: t.tagid, weight: Math.round(t.weight) }));
  if (tags.some((t) => rules.excludedTagIds.includes(t.tagId))) {
    return { ok: false, reason: "adult-only" };
  }
  if (tags.length < rules.minTags) return { ok: false, reason: "too-few-tags" };

  const header = item.assets?.header;
  if (!item.assets || !header) return { ok: false, reason: "no-art" };

  const reviews = item.reviews?.summary_filtered;
  if (!reviews || reviews.review_count === 0) return { ok: false, reason: "no-reviews" };

  const isFree = item.is_free === true;
  const purchase = item.best_purchase_option;
  if (!isFree && !purchase) {
    return { ok: false, reason: "not-purchasable", reviewCount: reviews.review_count };
  }

  const released = item.release?.steam_release_date;

  return {
    ok: true,
    game: {
      appid: item.appid,
      name: item.name.trim(),
      shortDescription: cleanDescription(item.basic_info?.short_description ?? ""),
      headerImage: buildAssetUrl(item.assets.asset_url_format, header),
      capsuleImage: item.assets.library_capsule
        ? buildAssetUrl(item.assets.asset_url_format, item.assets.library_capsule)
        : null,
      isFree,
      priceCents: isFree ? null : (purchase?.final_price_in_cents ?? null),
      originalPriceCents: isFree ? null : (purchase?.original_price_in_cents ?? null),
      discountPct: isFree ? 0 : (purchase?.discount_pct ?? 0),
      reviewCount: reviews.review_count,
      reviewPct: reviews.percent_positive,
      reviewScore: reviews.review_score,
      reviewLabel: reviews.review_score_label,
      releasedAt: released && released > 0 ? new Date(released * 1000) : null,
      contentDescriptorIds: descriptors,
      developers: names(item.basic_info?.developers),
      publishers: names(item.basic_info?.publishers),
      tags,
    },
  };
}

/** Normalize an item and apply every catalog rule, including the review threshold. */
export function toCatalogGame(
  item: StoreItem,
  rules: CatalogRules = DEFAULT_RULES,
): NormalizeResult {
  const result = normalize(item, rules);
  if (result.ok && result.game.reviewCount < rules.minReviews) {
    return { ok: false, reason: "too-few-reviews", reviewCount: result.game.reviewCount };
  }
  return result;
}
