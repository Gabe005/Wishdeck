import { describe, expect, it } from "vitest";
import type { CardData } from "@/lib/cards/card";
import { binderPages, sortBinder, type BinderEntry } from "@/lib/binder/sorting";

function entry(name: string, over: Partial<CardData> = {}, addedAt = "2026-12-01"): BinderEntry {
  return {
    card: {
      appid: name.length,
      name,
      shortDescription: "",
      headerImage: "",
      isFree: false,
      priceCents: 1999,
      originalPriceCents: null,
      discountPct: 0,
      reviewCount: 1000,
      reviewPct: 90,
      reviewScore: 8,
      reviewLabel: "Very Positive",
      popularityRank: 100,
      catalogSize: 1000,
      topTags: [],
      ...over,
    },
    addedAt,
    sentAt: null,
    confirmedAt: null,
  };
}

const names = (entries: BinderEntry[]) => entries.map((e) => e.card.name);

describe("sortBinder", () => {
  it("puts the newest additions first by default", () => {
    const list = [entry("old", {}, "2026-11-01"), entry("new", {}, "2026-12-02")];
    expect(names(sortBinder(list, "newest"))).toEqual(["new", "old"]);
  });

  it("puts the rarest cards first, and the least-reviewed first inside a tier", () => {
    const list = [
      entry("common", { popularityRank: 10 }),
      entry("holo", { popularityRank: 950 }),
      entry("rarer holo", { popularityRank: 990 }),
      entry("gold", { popularityRank: 800 }),
    ];
    expect(names(sortBinder(list, "rarity"))).toEqual(["rarer holo", "holo", "gold", "common"]);
  });

  it("sorts by price with free games first and unknown prices last", () => {
    const list = [
      entry("unpriced", { priceCents: null }),
      entry("cheap", { priceCents: 499 }),
      entry("free", { isFree: true, priceCents: null }),
    ];
    expect(names(sortBinder(list, "price"))).toEqual(["free", "cheap", "unpriced"]);
  });

  it("sorts by biggest discount", () => {
    const list = [
      entry("none"),
      entry("half", { discountPct: 50 }),
      entry("most", { discountPct: 90 }),
    ];
    expect(names(sortBinder(list, "discount"))).toEqual(["most", "half", "none"]);
  });

  it("doesn't reorder the list it was given", () => {
    const list = [entry("a", {}, "2026-11-01"), entry("bb", {}, "2026-12-01")];
    sortBinder(list, "newest");
    expect(names(list)).toEqual(["a", "bb"]);
  });
});

describe("binderPages", () => {
  it("fills pages of 9 pockets", () => {
    const pages = binderPages(Array.from({ length: 20 }, (_, i) => i));
    expect(pages.map((p) => p.length)).toEqual([9, 9, 2]);
  });

  it("always has at least one page", () => {
    expect(binderPages([])).toEqual([[]]);
  });
});
