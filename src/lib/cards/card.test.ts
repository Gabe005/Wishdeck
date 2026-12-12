import { describe, expect, it } from "vitest";
import {
  formatCount,
  formatPrice,
  priceLabel,
  reasonParts,
  rarityFor,
  serialNumber,
  starsFor,
} from "@/lib/cards/card";

describe("rarityFor (rarity = obscurity, ADR 0019)", () => {
  const size = 10_000;

  it("makes the most-reviewed games Common and the least-reviewed Holo", () => {
    expect(rarityFor(1, size)).toBe("common"); // e.g. Counter-Strike 2
    expect(rarityFor(2_500, size)).toBe("common");
    expect(rarityFor(2_501, size)).toBe("bronze");
    expect(rarityFor(5_001, size)).toBe("silver");
    expect(rarityFor(7_501, size)).toBe("gold");
    expect(rarityFor(9_200, size)).toBe("gold");
    expect(rarityFor(9_201, size)).toBe("holo");
    expect(rarityFor(10_000, size)).toBe("holo");
  });

  it("deals Holo to about 8% of the catalog", () => {
    const holos = Array.from({ length: size }, (_, i) => rarityFor(i + 1, size)).filter(
      (r) => r === "holo",
    ).length;
    expect(holos).toBe(800);
  });

  it("falls back to Common without a rank", () => {
    expect(rarityFor(null, size)).toBe("common");
    expect(rarityFor(5, 0)).toBe("common");
  });
});

describe("starsFor (score = level stars)", () => {
  it("turns % positive into 1-10 stars", () => {
    expect(starsFor(84)).toBe(8);
    expect(starsFor(97)).toBe(10);
    expect(starsFor(75)).toBe(8);
    expect(starsFor(74)).toBe(7);
    expect(starsFor(3)).toBe(1); // never zero stars
  });
});

describe("prices", () => {
  it("formats cents as US dollars", () => {
    expect(formatPrice(1499)).toBe("$14.99");
    expect(formatPrice(624)).toBe("$6.24");
    expect(formatPrice(5999)).toBe("$59.99");
  });

  it("labels free games and unknown prices", () => {
    expect(priceLabel({ isFree: true, priceCents: null })).toBe("Free");
    expect(priceLabel({ isFree: false, priceCents: 999 })).toBe("$9.99");
    expect(priceLabel({ isFree: false, priceCents: null })).toBeNull();
  });
});

describe("formatCount", () => {
  it("shortens review counts the way a card has room for", () => {
    expect(formatCount(950)).toBe("950");
    expect(formatCount(1000)).toBe("1k");
    expect(formatCount(1350)).toBe("1.4k");
    expect(formatCount(12408)).toBe("12k");
    expect(formatCount(908405)).toBe("908k");
    expect(formatCount(10_007_237)).toBe("10M");
    expect(formatCount(1_250_000)).toBe("1.3M");
  });
});

describe("serialNumber", () => {
  it("pads the rank to the catalog's width", () => {
    expect(serialNumber(417, 8193)).toBe("#0417 / 8,193");
    expect(serialNumber(1, 12400)).toBe("#00001 / 12,400");
    expect(serialNumber(null, 8193)).toBe("#—— / 8,193");
  });
});

describe("reasonParts", () => {
  it("explains a match and a wildcard, with the tags set apart", () => {
    expect(reasonParts({ kind: "match", tags: ["Roguelike", "Co-op"] })).toEqual({
      lead: "Because you like",
      tags: "Roguelike + Co-op",
    });
    expect(reasonParts({ kind: "wildcard", tags: ["Cozy"] })).toEqual({
      lead: "Something different:",
      tags: "Cozy",
    });
  });

  it("names only the stronger tag when both won't fit on one line", () => {
    expect(
      reasonParts({ kind: "match", tags: ["Open World Survival Craft", "Survival"] })?.tags,
    ).toBe("Open World Survival Craft");
  });

  it("prints nothing for an unexplained card", () => {
    expect(reasonParts(null)).toBeNull();
    expect(reasonParts(undefined)).toBeNull();
    expect(reasonParts({ kind: "match", tags: [] })).toBeNull();
  });
});
