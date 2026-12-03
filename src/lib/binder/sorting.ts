import { rarityFor, type CardData, type Rarity } from "@/lib/cards/card";

/**
 * The binder's pure half (ADR 0021): the entry shape, sorting and paging. No database
 * imports, so the browser can use it to re-sort without a round trip.
 */

export interface BinderEntry {
  card: CardData;
  /** ISO dates: they cross from the server to the browser as plain JSON. */
  addedAt: string;
  /** When "Wishlist on Steam" was clicked for it. */
  sentAt: string | null;
  /** When a Steam import (M3) found it on the Steam wishlist. */
  confirmedAt: string | null;
}

export const POCKETS_PER_PAGE = 9;

export type BinderSort = "newest" | "rarity" | "price" | "discount";

export const BINDER_SORTS: { id: BinderSort; label: string }[] = [
  { id: "newest", label: "Newest" },
  { id: "rarity", label: "Rarest" },
  { id: "price", label: "Cheapest" },
  { id: "discount", label: "Best deal" },
];

const RARITY_ORDER: Record<Rarity, number> = { holo: 0, gold: 1, silver: 2, bronze: 3, common: 4 };

/** What a game costs now, for sorting: free is 0, an unknown price sorts last. */
const priceOf = (card: CardData) =>
  card.isFree ? 0 : (card.priceCents ?? Number.POSITIVE_INFINITY);

const newestFirst = (a: BinderEntry, b: BinderEntry) => b.addedAt.localeCompare(a.addedAt);

export function sortBinder(entries: BinderEntry[], sort: BinderSort): BinderEntry[] {
  const sorted = [...entries];
  switch (sort) {
    case "newest":
      return sorted.sort(newestFirst);
    case "rarity":
      // Rarest tier first; inside a tier, the fewer reviews the rarer (higher rank).
      return sorted.sort((a, b) => {
        const tier =
          RARITY_ORDER[rarityFor(a.card.popularityRank, a.card.catalogSize)] -
          RARITY_ORDER[rarityFor(b.card.popularityRank, b.card.catalogSize)];
        return tier || (b.card.popularityRank ?? 0) - (a.card.popularityRank ?? 0);
      });
    case "price":
      return sorted.sort((a, b) => priceOf(a.card) - priceOf(b.card) || newestFirst(a, b));
    case "discount":
      return sorted.sort((a, b) => b.card.discountPct - a.card.discountPct || newestFirst(a, b));
  }
}

/** Split into binder pages of 9 pockets. An empty binder still has one (empty) page. */
export function binderPages<T>(items: T[], perPage = POCKETS_PER_PAGE): T[][] {
  if (items.length === 0) return [[]];
  const pages: T[][] = [];
  for (let i = 0; i < items.length; i += perPage) pages.push(items.slice(i, i + perPage));
  return pages;
}
