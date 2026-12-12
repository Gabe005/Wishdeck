import type { Catalog, GameVector } from "@/lib/recommender/types";

/**
 * A tiny hand-made catalog for unit tests ("fixture users" play these games). Tag scores
 * are given raw and scaled to length 1 here, exactly as the ingestion does.
 */
export const TAG = {
  roguelike: 1,
  coop: 2,
  farming: 3,
  cozy: 4,
  horror: 5,
  strategy: 6,
  action: 7,
  cityBuilder: 8,
  unnamed: 99,
} as const;

const NAMES: Record<number, string> = {
  1: "Roguelike",
  2: "Co-op",
  3: "Farming",
  4: "Cozy",
  5: "Horror",
  6: "Strategy",
  7: "Action",
  8: "City Builder",
};

export function game(
  appid: number,
  tags: Partial<Record<keyof typeof TAG, number>>,
  extra: Partial<Omit<GameVector, "appid" | "tagIds" | "scores">> = {},
): GameVector {
  const entries = Object.entries(tags).map(([k, v]) => [TAG[k as keyof typeof TAG], v!] as const);
  const length = Math.hypot(...entries.map(([, v]) => v));
  return {
    appid,
    tagIds: entries.map(([id]) => id),
    scores: entries.map(([, v]) => v / length),
    quality: 0.9,
    reviewScore: 8,
    reviewCount: 1000,
    popularityRank: appid,
    ...extra,
  };
}

export function catalogOf(games: GameVector[]): Catalog {
  return {
    games,
    byAppid: new Map(games.map((g) => [g.appid, g])),
    tagNames: new Map(Object.entries(NAMES).map(([id, name]) => [Number(id), name])),
  };
}

/** A small, varied shelf: roguelikes, cozy farms, horror, strategy, city builders. */
export const SHELF = catalogOf([
  game(1, { roguelike: 3, action: 1 }),
  game(2, { roguelike: 2, coop: 2, action: 1 }),
  game(3, { roguelike: 3, coop: 1 }),
  game(4, { coop: 3, action: 2 }),
  game(10, { farming: 3, cozy: 2 }),
  game(11, { farming: 2, cozy: 3, coop: 1 }),
  game(12, { cozy: 3 }),
  game(20, { horror: 3, action: 1 }),
  game(21, { horror: 3, coop: 2 }),
  game(30, { strategy: 3 }),
  game(31, { strategy: 2, cityBuilder: 3 }),
  game(32, { cityBuilder: 3, cozy: 1 }),
  game(40, { strategy: 3, cityBuilder: 1 }, { quality: 0.5 }),
  game(41, { action: 3 }, { reviewScore: 5 }),
]);
