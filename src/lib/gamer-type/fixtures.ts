import type { GameFacts, GamerInput } from "@/lib/gamer-type/types";

/**
 * A tiny hand-made catalog for the sample profiles. Each genre game N has a twin N+100 with
 * the same tags, so a profile can lean on a genre without one game owning all its hours
 * (which would make it The One-Game Devotee).
 */
const BASE: Omit<GameFacts, "appid" | "name" | "tags"> = {
  releaseYear: 2018,
  reviewPct: 90,
  reviewCount: 100_000,
  isFree: false,
  discountPct: 0,
};

const GENRES: [number, string, string[], Partial<GameFacts>?][] = [
  [1, "Empire of Turns", ["Strategy", "Turn-Based Strategy", "4X", "Historical"]],
  [2, "Ashen Keep", ["Souls-like", "Difficult", "RPG", "Open World"]],
  [
    3,
    "Turnip Valley",
    ["Farming Sim", "Life Sim", "Pixel Graphics", "Cozy", "Indie"],
    { reviewCount: 300_000 },
  ],
  [4, "Conveyor Planet", ["Automation", "Base Building", "Simulation", "Strategy"]],
  [5, "The Long Letter", ["Story Rich", "RPG", "Choices Matter", "Fantasy"]],
  [6, "Breach Squad", ["FPS", "Shooter", "Multiplayer", "Competitive", "Team-Based"]],
  [7, "Couch Chaos", ["Multiplayer", "Co-op", "Party", "Online Co-Op", "Funny"]],
  [8, "Small Moth", ["Indie", "Platformer", "2D", "Pixel Graphics"], { reviewCount: 1_200 }],
  [9, "The Quiet House", ["Horror", "Psychological Horror", "Atmospheric"]],
  [10, "Cold Island", ["Survival", "Open World Survival Craft", "Crafting"]],
  [11, "Mirror Rooms", ["Puzzle", "Logic", "First-Person"]],
  [12, "Apex Circuit", ["Racing", "Driving", "Simulation"]],
  [13, "Iron Fist Arena", ["Fighting", "2D Fighter", "Competitive"]],
  [14, "Old Gold", ["Action", "Classic"], { releaseYear: 2004 }],
  [15, "Rough Diamond", ["Action", "Simulation"], { reviewPct: 55 }],
  [16, "Sale Saga", ["Adventure"], { discountPct: 50 }],
  [17, "Free Fall", ["Adventure"], { isFree: true }],
  [18, "Pocket League", ["Sports", "Arcade"]],
  [19, "Jump Story", ["Platformer", "3D"]],
];

export const FACTS = new Map<number, GameFacts>(
  GENRES.flatMap(([appid, name, tags, extra]) => [
    { ...BASE, appid, name, tags, ...extra },
    { ...BASE, appid: appid + 100, name: `${name} II`, tags, ...extra },
  ]).map((g) => [g.appid, g]),
);

/** An appid the catalog doesn't have (most libraries hold some). */
export const UNKNOWN = 999;

/** Build an input: `played` is [appid, hours] pairs. */
export function profile(
  played: [number, number][],
  rest: Partial<Omit<GamerInput, "library" | "facts">> = {},
): GamerInput {
  return {
    library: played.map(([appid, hours]) => ({ appid, minutes: hours * 60 })),
    wantList: [],
    wants: [],
    passes: [],
    facts: FACTS,
    ...rest,
  };
}

/** A genre game and its twin, at `hours` each. */
export const both = (appid: number, hours: number): [number, number][] => [
  [appid, hours],
  [appid + 100, hours],
];

/** `n` distinct appids that aren't in the catalog: passes, unplayed games... */
export const filler = (n: number, from = 500) => Array.from({ length: n }, (_, i) => from + i);
