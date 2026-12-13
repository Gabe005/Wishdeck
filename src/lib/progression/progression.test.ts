import { describe, expect, it } from "vitest";
import {
  levelFor,
  newlyUnlocked,
  xpForSwipe,
  xpToReach,
  type SwipeStats,
} from "@/lib/progression/progression";

describe("xpForSwipe", () => {
  it("rewards wanting more than passing, and Holo pulls a bit more", () => {
    expect(xpForSwipe("pass", "common")).toBe(1);
    expect(xpForSwipe("want", "gold")).toBe(3);
    expect(xpForSwipe("want", "holo")).toBe(5);
    expect(xpForSwipe("pass", "holo")).toBe(3);
  });
});

describe("levels", () => {
  it("need 20 more XP for each level than the one before", () => {
    expect([1, 2, 3, 4, 5, 6].map(xpToReach)).toEqual([0, 20, 60, 120, 200, 300]);
  });

  it("report level, title and progress", () => {
    expect(levelFor(0)).toMatchObject({ level: 1, title: "Drifter", into: 0, span: 20 });
    expect(levelFor(19).level).toBe(1);
    expect(levelFor(20)).toMatchObject({ level: 2, title: "Rookie Collector", into: 0, span: 40 });
    expect(levelFor(80)).toMatchObject({ level: 3, into: 20, span: 60 });
    expect(levelFor(80).progress).toBeCloseTo(1 / 3);
  });

  it("keep the last title for very high levels", () => {
    expect(levelFor(1_000_000).title).toBe("Legend");
  });
});

describe("achievements", () => {
  const none: SwipeStats = {
    swipes: 0,
    wants: 0,
    passes: 0,
    holoWants: 0,
    freeWants: 0,
    bigDiscountWants: 0,
    nightSwipe: false,
  };
  const ids = (stats: SwipeStats, have: string[] = []) =>
    newlyUnlocked(stats, new Set(have)).map((a) => a.id);

  it("unlock when their condition is first met", () => {
    expect(ids(none)).toEqual([]);
    expect(ids({ ...none, swipes: 1, wants: 1 })).toEqual(["first-pick"]);
    expect(ids({ ...none, swipes: 1, wants: 1, holoWants: 1 })).toEqual([
      "first-pick",
      "holo-pull",
    ]);
  });

  it("announce the Gamer Type at 30 swipes, not 29", () => {
    expect(ids({ ...none, swipes: 29 })).toEqual([]);
    expect(ids({ ...none, swipes: 30 })).toEqual(["read-the-room"]);
  });

  it("never unlock twice", () => {
    expect(ids({ ...none, swipes: 12, wants: 10 }, ["first-pick", "wishful-thinker"])).toEqual([]);
  });

  it("cover counts, deals and the night owl", () => {
    const busy = {
      ...none,
      swipes: 260,
      wants: 3,
      passes: 50,
      freeWants: 3,
      bigDiscountWants: 1,
      nightSwipe: true,
    };
    expect(ids(busy)).toEqual([
      "first-pick",
      "read-the-room",
      "deck-diver",
      "shuffle-master",
      "tough-crowd",
      "bargain-hunter",
      "free-spirit",
      "night-owl",
    ]);
  });
});
