/**
 * Everything a collectible game card displays, plus the small pure helpers that turn raw
 * catalog values into card text. See docs/decisions/0009-visual-direction-collectible-card.md.
 */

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
}

export type Rarity = "holo" | "gold" | "silver" | "bronze" | "common";

/**
 * The card's frame comes from its Steam review rating (ADR 0009):
 * Overwhelmingly Positive = Holo, Very Positive = Gold, (Mostly) Positive = Silver,
 * Mixed = Bronze, anything negative = Common.
 */
export function rarityFor(reviewScore: number): Rarity {
  if (reviewScore >= 9) return "holo";
  if (reviewScore === 8) return "gold";
  if (reviewScore >= 6) return "silver";
  if (reviewScore === 5) return "bronze";
  return "common";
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
