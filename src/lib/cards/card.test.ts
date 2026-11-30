import { describe, expect, it } from "vitest";
import { formatCount, formatPrice, priceLabel, rarityFor, serialNumber } from "@/lib/cards/card";

describe("rarityFor", () => {
  it("maps Steam's 1-9 review score to a card tier", () => {
    expect(rarityFor(9)).toBe("holo"); // Overwhelmingly Positive
    expect(rarityFor(8)).toBe("gold"); // Very Positive
    expect(rarityFor(7)).toBe("silver"); // Positive
    expect(rarityFor(6)).toBe("silver"); // Mostly Positive
    expect(rarityFor(5)).toBe("bronze"); // Mixed
    expect(rarityFor(4)).toBe("common"); // Mostly Negative
    expect(rarityFor(1)).toBe("common"); // Overwhelmingly Negative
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
