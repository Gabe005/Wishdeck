/**
 * Everything a collectible game card displays, plus the small pure helpers that turn raw
 * catalog values into card text. See docs/decisions/0009-visual-direction-collectible-card.md.
 */

import type { Reason } from "@/lib/recommender/types";

export interface CardData {
  appid: number;
  name: string;
  shortDescription: string;
  headerImage: string;
  isFree: boolean;
  priceCents: number | null;
  originalPriceCents: number | null;
  discountPct: number;
  reviewCount: number;
  reviewPct: number;
  /** Steam's 1-9 scale (9 = Overwhelmingly Positive). */
  reviewScore: number;
  reviewLabel: string;
  popularityRank: number | null;
  catalogSize: number;
  /** The game's most distinctive tags (highest TF-IDF score), at most 3. */
  topTags: string[];
  /** Why the deck dealt it (ADR 0006): set on dealt cards only, not in the binder or search. */
  reason?: Reason | null;
}

/**
 * The reason line printed on a dealt card (ADR 0033), in two parts so the tags can be set
 * in bold: "Because you like" + "Roguelike + Co-op", "Hidden gem for fans of" + "Roguelike",
 * or "Something different:" + "Cozy".
 */
export function reasonParts(
  reason: Reason | null | undefined,
): { lead: string; tags: string } | null {
  if (!reason || reason.tags.length === 0) return null;
  const lead = REASON_LEAD[reason.kind];
  const both = reason.tags.join(" + ");
  // One printed line holds about 46 characters. Rather than cut a tag off mid-word, name
  // only the stronger one: "Because you like Open World Survival Craft".
  const tags = `${lead} ${both}`.length <= REASON_MAX_CHARS ? both : reason.tags[0]!;
  return { lead, tags };
}

export const REASON_MAX_CHARS = 46;

const REASON_LEAD: Record<Reason["kind"], string> = {
  match: "Because you like",
  gem: "Hidden gem for fans of",
  wildcard: "Something different:",
};

export type Rarity = "holo" | "gold" | "silver" | "bronze" | "common";

/**
 * Rarity means *obscurity* (ADR 0019): the fewer people have reviewed a game, the rarer
 * its card. Tiers come from the game's place in the catalog, ranked by review count:
 *
 *   most-reviewed 25% -> Common, next 25% -> Bronze, next 25% -> Silver,
 *   next 17% -> Gold, least-reviewed 8% -> Holo (a hidden-gem pull).
 *
 * Using shares of the catalog (not fixed review counts) keeps the tiers balanced as the
 * catalog grows. Quality is shown separately, by the level stars (see starsFor).
 */
export const RARITY_CUTOFFS = { bronze: 0.25, silver: 0.5, gold: 0.75, holo: 0.92 } as const;

export function rarityFor(popularityRank: number | null, catalogSize: number): Rarity {
  if (popularityRank === null || catalogSize <= 0) return "common";
  const share = popularityRank / catalogSize; // near 0 = most reviewed, near 1 = least
  if (share > RARITY_CUTOFFS.holo) return "holo";
  if (share > RARITY_CUTOFFS.gold) return "gold";
  if (share > RARITY_CUTOFFS.silver) return "silver";
  if (share > RARITY_CUTOFFS.bronze) return "bronze";
  return "common";
}

/** A card's level stars (ADR 0019): its % positive, out of 10. 84% -> 8, 97% -> 10. */
export function starsFor(reviewPct: number): number {
  return Math.min(10, Math.max(1, Math.round(reviewPct / 10)));
}

export const RARITY_LABEL: Record<Rarity, string> = {
  holo: "Holo",
  gold: "Gold",
  silver: "Silver",
  bronze: "Bronze",
  common: "Common",
};

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

/** 1499 -> "$14.99". Free games and unknown prices are handled by the caller. */
export function formatPrice(cents: number): string {
  return usd.format(cents / 100);
}

/** What the price strip says: "Free", "$14.99", or nothing if the price is unknown. */
export function priceLabel(card: Pick<CardData, "isFree" | "priceCents">): string | null {
  if (card.isFree) return "Free";
  return card.priceCents === null ? null : formatPrice(card.priceCents);
}

/** 908405 -> "908k", 12408 -> "12.4k", 950 -> "950". */
export function formatCount(n: number): string {
  if (n >= 1_000_000) return `${trim(n / 1_000_000)}M`;
  if (n >= 10_000) return `${Math.round(n / 1000)}k`;
  if (n >= 1_000) return `${trim(n / 1000)}k`;
  return String(n);
}
const trim = (n: number) => n.toFixed(1).replace(/\.0$/, "");

/** The serial number in the card's corner: rank 417 of 8,193 -> "#0417 / 8,193". */
export function serialNumber(rank: number | null, catalogSize: number): string {
  const total = catalogSize.toLocaleString("en-US");
  if (rank === null) return `#—— / ${total}`;
  const width = Math.max(4, String(catalogSize).length);
  return `#${String(rank).padStart(width, "0")} / ${total}`;
}
