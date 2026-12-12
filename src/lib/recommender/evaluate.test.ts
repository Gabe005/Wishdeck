import { describe, expect, it } from "vitest";
import { evaluate, RANKERS } from "@/lib/recommender/evaluate";
import { catalogOf, game } from "@/lib/recommender/fixtures";
import { seededRandom } from "@/lib/recommender/math";
import { NO_SIGNALS } from "@/lib/recommender/types";

// A fixture user who only wants roguelikes, in a catalog where the popular games are not.
const catalog = catalogOf([
  ...Array.from({ length: 6 }, (_, i) => game(100 + i, { action: 3 }, { popularityRank: i + 1 })),
  ...Array.from({ length: 10 }, (_, i) =>
    game(200 + i, { roguelike: 3, coop: (i % 3) + 1 }, { popularityRank: 100 + i }),
  ),
]);
const signals = {
  ...NO_SIGNALS,
  played: [200, 201, 202].map((appid) => ({ appid, minutes: 600 })),
  steamWishlist: [203, 204, 205, 206, 207],
  wants: [205], // also wanted in Wishdeck: must not leak the answer when 205 is hidden
};

describe("evaluate", () => {
  it("finds hidden wishlist games that the popularity baseline misses", () => {
    const result = evaluate({
      catalog,
      signals,
      owned: [200, 201, 202],
      heldOut: "wishlist",
      at: 3,
      random: seededRandom(1),
    });
    expect(result.hidden).toBe(5);
    expect(result.hits.recommender).toBe(5);
    expect(result.hits.popular).toBe(0);
  });

  it("hides every game exactly once across the folds", () => {
    const result = evaluate({
      catalog,
      signals,
      owned: [200, 201, 202],
      heldOut: "library",
      rankers: ["recommender"],
      folds: 3,
      at: 100,
      random: seededRandom(2),
    });
    // With a top-100 cut-off every eligible hidden game is found: the count is the pool.
    expect(result.hidden).toBe(3);
    expect(result.hits.recommender).toBe(3);
  });

  it("never ranks a game the person already owns or wishlisted", () => {
    const exclude = new Set([200, 201, 202, 203]);
    const ranked = RANKERS.recommender!.rank(catalog, signals, exclude);
    expect(ranked.some((a) => exclude.has(a))).toBe(false);
  });
});
