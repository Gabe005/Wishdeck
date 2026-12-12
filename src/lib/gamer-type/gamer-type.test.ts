import { describe, expect, it } from "vitest";
import { ARCHETYPES, ramp, type ArchetypeId } from "@/lib/gamer-type/archetypes";
import { ARCHETYPE_COPY, describe as describeType } from "@/lib/gamer-type/copy";
import { gamerTypeOf } from "@/lib/gamer-type/engine";
import { extractFeatures, weightedMedian } from "@/lib/gamer-type/features";
import { groupsOf } from "@/lib/gamer-type/groups";
import { both, filler, profile, UNKNOWN } from "@/lib/gamer-type/fixtures";
import type { GamerInput } from "@/lib/gamer-type/types";

const typeOf = (input: GamerInput) => {
  const t = gamerTypeOf(input);
  if (!t) throw new Error("expected a type");
  return t;
};

/** One library per archetype: the "done when" of Milestone 5. */
const SAMPLES: Record<ArchetypeId, GamerInput> = {
  devotee: profile([[5, 800], ...both(11, 50)]),
  glutton: profile(both(2, 150)),
  horror: profile([...both(9, 60), ...both(18, 60)]),
  fighter: profile(both(13, 80)),
  racer: profile([...both(12, 60), ...both(19, 60)]),
  puzzler: profile([...both(11, 60), ...both(19, 60)]),
  homesteader: profile(both(3, 120)),
  architect: profile(both(4, 120)),
  survivalist: profile(both(10, 120)),
  tactician: profile(both(1, 120)),
  shooter: profile(both(6, 120)),
  lore: profile(both(5, 120)),
  indie: profile(both(8, 40)),
  squad: profile(both(7, 120)),
  tourist: profile([1, 3, 5, 9, 10, 11, 12, 14, 15, 19].map((appid) => [appid, 10])),
};

describe("sample profiles", () => {
  it.each(Object.entries(SAMPLES))("%s lands on its own type", (id, input) => {
    expect(typeOf(input).primary).toBe(id);
  });

  it("covers every archetype", () => {
    expect(Object.keys(SAMPLES).sort()).toEqual([...Object.keys(ARCHETYPES), "tourist"].sort());
  });
});

describe("ties and overlaps", () => {
  it("a shooter fan who plays online is a Shooter first, with Squad Leader close behind", () => {
    const t = typeOf(SAMPLES.shooter);
    expect(t.ranked.find((r) => r.id === "squad")!.score).toBe(1);
    expect(t.primary).toBe("shooter");
  });

  it("souls-likes with few hours make a Lore Archaeologist, not a Glutton", () => {
    expect(typeOf(profile(both(2, 10))).primary).toBe("lore");
  });

  it("one game owning most hours beats any genre", () => {
    expect(typeOf(profile([[1, 900], ...both(5, 100)])).primary).toBe("devotee");
  });

  it("a big cozy hit tagged Indie is not an Indie Scout: it has too many reviews", () => {
    const t = typeOf(SAMPLES.homesteader);
    expect(t.features.groups.indie).toBe(1);
    expect(t.ranked.find((r) => r.id === "indie")!.score).toBe(0);
  });
});

describe("modifiers", () => {
  const strategy = both(1, 60);

  it("Backlog Dragon: most of a big library is unplayed", () => {
    const input = profile([...strategy, ...filler(20).map((a): [number, number] => [a, 0])]);
    expect(typeOf(input).modifier).toBe("backlogDragon");
  });

  it("no Backlog Dragon for a small library, however unplayed", () => {
    const input = profile([...strategy, ...filler(6).map((a): [number, number] => [a, 0])]);
    expect(typeOf(input).modifier).toBeNull();
  });

  it("Bargain Hunter: most of the want list is free or on sale", () => {
    const input = profile(strategy, { wantList: [16, 116, 17, 117, 1] });
    expect(typeOf(input).modifier).toBe("bargainHunter");
  });

  it("Retro Soul: the typical game is old", () => {
    expect(typeOf(profile(both(14, 60))).modifier).toBe("retroSoul");
  });

  it("Contrarian: time goes to Mixed-rated games", () => {
    expect(typeOf(profile([...strategy, ...both(15, 40)])).modifier).toBe("contrarian");
  });

  it("Hard to Please and Easily Delighted read the right-swipe rate", () => {
    expect(typeOf(profile(strategy, { wants: filler(3), passes: filler(40, 600) })).modifier).toBe(
      "hardToPlease",
    );
    expect(typeOf(profile(strategy, { wants: filler(30), passes: filler(5, 600) })).modifier).toBe(
      "easilyDelighted",
    );
  });

  it("an ordinary profile gets no modifier", () => {
    expect(typeOf(SAMPLES.tactician).modifier).toBeNull();
  });
});

describe("guests and thin data", () => {
  it("a guest gets a provisional type from right swipes after 30 swipes", () => {
    const t = typeOf(profile([], { wants: [9, 109, 1], passes: filler(27) }));
    expect(t.provisional).toBe(true);
    expect(t.primary).toBe("horror");
    expect(describeType(t).body).toContain("of your right swipes went");
  });

  it("a guest can't be a One-Game Devotee or a Backlog Dragon", () => {
    const t = typeOf(profile([], { wants: [5], passes: filler(29) }));
    expect(t.ranked.find((r) => r.id === "devotee")!.score).toBe(0);
    expect(t.modifier).not.toBe("backlogDragon");
  });

  it("says nothing with 29 swipes and no library", () => {
    expect(gamerTypeOf(profile([], { wants: filler(10), passes: filler(19, 600) }))).toBeNull();
  });

  it("a tiny library falls back to swipes when there are enough", () => {
    const input = profile([[1, 5]], { wants: [9, 109], passes: filler(28) });
    expect(typeOf(input).features.source).toBe("swipes");
    expect(gamerTypeOf(profile([[1, 5]]))).toBeNull();
  });
});

describe("extractFeatures", () => {
  it("counts all hours but only tags what the catalog knows, and reports coverage", () => {
    const f = extractFeatures(
      profile([
        [1, 10],
        [UNKNOWN, 30],
      ]),
    )!;
    expect(f.totalHours).toBe(40);
    expect(f.coverage).toBeCloseTo(0.25, 6);
    expect(f.groups.strategy).toBe(1);
    expect(f.topGame).toEqual({ name: null, hours: 30, share: 0.75 });
  });

  it("counts a game once per group, however many of the group's tags it has", () => {
    const f = extractFeatures(
      profile([
        [1, 10],
        [5, 30],
      ]),
    )!;
    expect(f.groups.strategy).toBeCloseTo(0.25, 6);
    expect(f.topTags[0]).toEqual({ name: "Choices Matter", share: 0.75 });
  });

  it("only reads a game's top 7 tags", () => {
    const tags = ["A", "B", "C", "D", "E", "F", "G", "Horror"];
    expect(groupsOf(tags).has("horror")).toBe(false);
    expect(groupsOf(["Horror", ...tags]).has("horror")).toBe(true);
  });
});

describe("helpers", () => {
  it("ramp is flat outside its range", () => {
    expect([ramp(0, 1, 3), ramp(2, 1, 3), ramp(9, 1, 3)]).toEqual([0, 0.5, 1]);
  });

  it("weightedMedian follows the weight, not the count", () => {
    const items = [
      { value: 2004, weight: 1 },
      { value: 2010, weight: 1 },
      { value: 2020, weight: 10 },
    ];
    expect(weightedMedian(items)).toBe(2020);
    expect(weightedMedian([])).toBeNull();
  });
});

describe("copy", () => {
  it.each(Object.entries(SAMPLES))("%s reads cleanly, with real numbers", (_, input) => {
    const words = describeType(typeOf(input));
    const text = [words.name, words.tagline, words.body, words.modifier?.line ?? ""].join(" ");
    expect(text).not.toMatch(/undefined|NaN|null|\[object/);
  });

  it("fills in the Devotee's game and hours", () => {
    expect(describeType(typeOf(SAMPLES.devotee)).body).toMatch(
      /^The Long Letter has eaten 800 hours of your life, 89% of everything/,
    );
  });

  it("names 'one game' when the top game isn't in the catalog", () => {
    const words = describeType(typeOf(profile([[UNKNOWN, 900], ...both(1, 50)])));
    expect(words.body).toMatch(/^One game has eaten 900 hours/);
  });

  it("every archetype has a distinct name", () => {
    const names = Object.values(ARCHETYPE_COPY).map((c) => c.name);
    expect(new Set(names).size).toBe(names.length);
  });
});
