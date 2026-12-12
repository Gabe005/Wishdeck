import { describe, expect, it } from "vitest";
import { deal, hiddenGems, sampleByScore, wildcards } from "@/lib/recommender/deal";
import { catalogOf, game, SHELF, TAG } from "@/lib/recommender/fixtures";
import { qualityOf, seededRandom, wilsonLowerBound } from "@/lib/recommender/math";
import { rank, reasonTags, similarity } from "@/lib/recommender/rank";
import { buildTaste, DEFAULT_WEIGHTS, norm } from "@/lib/recommender/taste";
import { NO_SIGNALS, type Signals } from "@/lib/recommender/types";

const signals = (s: Partial<Signals>): Signals => ({ ...NO_SIGNALS, ...s });
const hours = (h: number) => h * 60;

describe("wilsonLowerBound", () => {
  it("doesn't let three happy reviewers beat fifty thousand", () => {
    expect(wilsonLowerBound(3, 3)).toBeCloseTo(0.44, 2);
    expect(wilsonLowerBound(48_000, 50_000)).toBeCloseTo(0.958, 3);
  });

  it("is 0 with no reviews and never negative", () => {
    expect(wilsonLowerBound(0, 0)).toBe(0);
    expect(wilsonLowerBound(0, 10)).toBe(0);
  });

  it("reads the catalog's rounded percentage", () => {
    expect(qualityOf(96, 50_000)).toBeCloseTo(wilsonLowerBound(48_000, 50_000), 6);
  });
});

describe("seededRandom", () => {
  it("repeats for the same seed and differs for another", () => {
    const a = seededRandom(42);
    const b = seededRandom(42);
    const c = seededRandom(43);
    const first = [a(), a(), a()];
    expect([b(), b(), b()]).toEqual(first);
    expect(c()).not.toBe(first[0]);
    expect(first.every((n) => n >= 0 && n < 1)).toBe(true);
  });
});

describe("buildTaste", () => {
  it("weights playtime by ln(1 + hours), so 500 h counts more than 5 h but not 100x", () => {
    const heavy = buildTaste(SHELF, signals({ played: [{ appid: 12, minutes: hours(500) }] }));
    const light = buildTaste(SHELF, signals({ played: [{ appid: 12, minutes: hours(5) }] }));
    const ratio = heavy.get(TAG.cozy)! / light.get(TAG.cozy)!;
    expect(ratio).toBeCloseTo(Math.log(501) / Math.log(6), 6);
    expect(ratio).toBeLessThan(5);
  });

  it("ignores games owned but never played, and games outside the catalog", () => {
    const taste = buildTaste(
      SHELF,
      signals({
        played: [
          { appid: 1, minutes: 0 },
          { appid: 999, minutes: hours(80) },
        ],
      }),
    );
    expect(taste.size).toBe(0);
  });

  it("lets a pass push a tag below zero", () => {
    const taste = buildTaste(SHELF, signals({ passes: [20] }));
    expect(taste.get(TAG.horror)!).toBeLessThan(0);
  });

  it("counts a want 1.5x a Steam wishlist entry", () => {
    const wish = buildTaste(SHELF, signals({ steamWishlist: [30] }));
    const want = buildTaste(SHELF, signals({ wants: [30] }));
    expect(want.get(TAG.strategy)! / wish.get(TAG.strategy)!).toBeCloseTo(1.5, 6);
  });

  it("can keep only the top N played games, flat (the Milestone 3 deck)", () => {
    const taste = buildTaste(
      SHELF,
      signals({
        played: [
          { appid: 1, minutes: hours(300) },
          { appid: 10, minutes: hours(2) },
        ],
      }),
      { ...DEFAULT_WEIGHTS, playtime: "flat", topPlayed: 1 },
    );
    expect(taste.has(TAG.farming)).toBe(false);
    expect(taste.get(TAG.roguelike)).toBeCloseTo(SHELF.byAppid.get(1)!.scores[0]!, 6);
  });
});

describe("rank", () => {
  // A fixture user: lots of roguelike hours, a little co-op.
  const roguelikeFan = buildTaste(
    SHELF,
    signals({
      played: [
        { appid: 1, minutes: hours(400) },
        { appid: 4, minutes: hours(10) },
      ],
    }),
  );

  it("puts the games most like your taste first", () => {
    const top = rank(SHELF, roguelikeFan, { exclude: new Set([1, 4]) }).slice(0, 2);
    expect(top.map((s) => s.game.appid).sort()).toEqual([2, 3]);
  });

  it("scores an identical game with similarity 1", () => {
    const taste = buildTaste(SHELF, signals({ wants: [12] }));
    expect(similarity(taste, norm(taste), SHELF.byAppid.get(12)!)).toBeCloseTo(1, 6);
  });

  it("lets review quality nudge the order, not override taste", () => {
    const shelf = catalogOf([
      game(1, { strategy: 3 }, { quality: 0.95 }),
      game(2, { strategy: 3 }, { quality: 0.4 }),
      game(3, { cozy: 3 }, { quality: 1 }),
    ]);
    const taste = buildTaste(shelf, signals({ wants: [1] }));
    const ranked = rank(shelf, taste).map((s) => s.game.appid);
    expect(ranked).toEqual([1, 2, 3]);
  });

  it("favors widely played games through the popularity prior", () => {
    const shelf = catalogOf([
      game(1, { strategy: 3 }, { reviewCount: 200 }),
      game(2, { strategy: 3 }, { reviewCount: 200_000 }),
      game(3, { cozy: 1 }),
    ]);
    const taste = buildTaste(shelf, signals({ wants: [3], steamWishlist: [1, 2] }));
    const exclude = new Set([3]);
    expect(rank(shelf, taste, { exclude }).map((s) => s.game.appid)[0]).toBe(2);
    // Without the prior, the two are tied on taste and quality: the lower appid comes first.
    expect(rank(shelf, taste, { exclude, popularityWeight: 0 }).map((s) => s.game.appid)[0]).toBe(
      1,
    );
  });

  it("skips excluded games and anything rated below Positive", () => {
    const ranked = rank(SHELF, roguelikeFan, { exclude: new Set([2]) }).map((s) => s.game.appid);
    expect(ranked).not.toContain(2);
    expect(ranked).not.toContain(41);
  });
});

describe("reasonTags", () => {
  it("names the two shared tags that add the most to the match", () => {
    const taste = buildTaste(
      SHELF,
      signals({ wants: [2], played: [{ appid: 1, minutes: hours(50) }] }),
    );
    expect(reasonTags(SHELF, taste, SHELF.byAppid.get(3)!)).toEqual(["Roguelike", "Co-op"]);
  });

  it("never names an unnamed tag or one you dislike", () => {
    const shelf = catalogOf([game(1, { unnamed: 3, horror: 1 }), game(2, { horror: 3 })]);
    const taste = buildTaste(shelf, signals({ wants: [1], passes: [2] }));
    expect(reasonTags(shelf, taste, shelf.byAppid.get(1)!)).toEqual([]);
  });
});

describe("sampleByScore", () => {
  it("draws the top matches far more often than the tail", () => {
    const pool = Array.from({ length: 50 }, (_, i) => ({
      game: game(i + 1, { action: 1 }),
      similarity: 0.6 - i * 0.01,
      score: 0.6 - i * 0.01,
    }));
    const random = seededRandom(7);
    const counts = new Map<number, number>();
    for (let run = 0; run < 400; run++) {
      for (const s of sampleByScore(pool, 8, random)) {
        counts.set(s.game.appid, (counts.get(s.game.appid) ?? 0) + 1);
      }
    }
    expect(counts.get(1) ?? 0).toBeGreaterThan(5 * (counts.get(40) ?? 0));
    expect(new Set(counts.keys()).size).toBeGreaterThan(8); // not always the same 8
  });

  it("never draws a game twice", () => {
    const pool = Array.from({ length: 10 }, (_, i) => ({
      game: game(i + 1, { action: 1 }),
      similarity: 0.5,
      score: 0.5,
    }));
    const drawn = sampleByScore(pool, 10, seededRandom(1)).map((s) => s.game.appid);
    expect(new Set(drawn).size).toBe(10);
  });
});

describe("wildcards", () => {
  it("are well reviewed and built on tags you haven't explored", () => {
    const taste = buildTaste(SHELF, signals({ played: [{ appid: 1, minutes: hours(100) }] }));
    const appids = wildcards(SHELF, taste, new Set()).map((g) => g.appid);
    expect(appids).toContain(10); // Farming + Cozy: untried
    expect(appids).not.toContain(2); // Roguelike: yours already
    expect(appids).not.toContain(40); // untried, but only 50% quality
  });

  it("don't deal a tag you keep passing on", () => {
    const taste = buildTaste(SHELF, signals({ wants: [1], passes: [20, 21] }));
    const appids = wildcards(SHELF, taste, new Set()).map((g) => g.appid);
    expect(appids).not.toContain(20);
    expect(appids).not.toContain(21);
  });
});

describe("hiddenGems", () => {
  it("are your matches among the least-reviewed quarter of the catalog", () => {
    const taste = buildTaste(SHELF, signals({ wants: [10] }));
    const gems = hiddenGems(SHELF, taste, new Set([10])).map((s) => s.game.appid);
    // SHELF ranks games by appid out of 14: only ranks above 10.5 count as Gold or Holo.
    expect(gems.length).toBeGreaterThan(0);
    expect(gems.every((a) => a / SHELF.games.length > 0.75)).toBe(true);
    expect(gems).toContain(11);
  });
});

describe("deal", () => {
  const taste = buildTaste(
    SHELF,
    signals({ played: [{ appid: 1, minutes: hours(200) }], starterPicks: [10] }),
  );

  it("deals the limit, with no repeats and nothing excluded", () => {
    const exclude = new Set([1, 10]);
    const hand = deal({ catalog: SHELF, taste, exclude, limit: 10, random: seededRandom(3) });
    const appids = hand.map((p) => p.appid);
    expect(appids).toHaveLength(10);
    expect(new Set(appids).size).toBe(10);
    expect(appids.some((a) => exclude.has(a))).toBe(false);
  });

  it("deals 7 explained matches, 1 hidden gem and 2 wildcards out of 10", () => {
    const shelf = catalogOf(
      Array.from({ length: 60 }, (_, i) =>
        game(i + 1, i % 2 ? { roguelike: 3, coop: 1 } : { farming: 3, cozy: 2 }, {
          popularityRank: i + 1,
          reviewCount: 10_000 - i * 100,
        }),
      ),
    );
    const fan = buildTaste(shelf, signals({ wants: [2] }));
    const hand = deal({
      catalog: shelf,
      taste: fan,
      exclude: new Set([2]),
      limit: 10,
      random: seededRandom(4),
    });
    const kinds = hand.map((p) => p.reason?.kind);
    expect(kinds.filter((k) => k === "match")).toHaveLength(7);
    expect(kinds.filter((k) => k === "gem")).toHaveLength(1);
    expect(kinds.filter((k) => k === "wildcard")).toHaveLength(2);
    expect(hand.every((p) => p.reason!.tags.length > 0)).toBe(true);
    // The gem comes from the least-reviewed quarter of the catalog (Gold or Holo).
    const gem = shelf.byAppid.get(hand.find((p) => p.reason?.kind === "gem")!.appid)!;
    expect(gem.popularityRank! / 60).toBeGreaterThan(0.75);
  });

  it("deals the same hand for the same seed", () => {
    const input = { catalog: SHELF, taste, exclude: new Set<number>(), limit: 6 };
    expect(deal({ ...input, random: seededRandom(9) })).toEqual(
      deal({ ...input, random: seededRandom(9) }),
    );
  });

  it("deals random Positive-or-better games, unexplained, to a guest with no taste yet", () => {
    const hand = deal({
      catalog: SHELF,
      taste: new Map(),
      exclude: new Set(),
      limit: 4,
      random: seededRandom(5),
    });
    expect(hand).toHaveLength(4);
    expect(hand.every((p) => p.reason === null && p.appid !== 41)).toBe(true);
  });

  it("deals what's left when you've swiped almost everything", () => {
    const exclude = new Set(SHELF.games.map((g) => g.appid).filter((a) => a !== 12 && a !== 30));
    const hand = deal({ catalog: SHELF, taste, exclude, limit: 10, random: seededRandom(6) });
    expect(hand.map((p) => p.appid).sort((a, b) => a - b)).toEqual([12, 30]);
  });
});
