import type { Catalog, Signals, Taste } from "@/lib/recommender/types";

/**
 * How much each kind of signal counts (ADR 0006, section 2). Starting guesses, checked by
 * the offline evaluation (docs/build-guide/04-recommender.md#evaluation).
 */
export interface TasteWeights {
  /** "log": ln(1 + hours), so 500 hours beats 5 but not 100x over. "flat": 1 per game. */
  playtime: "log" | "flat";
  /** Use only your N most-played games (the Milestone 3 deck used 10). Null = all of them. */
  topPlayed: number | null;
  steamWishlist: number;
  want: number;
  pass: number;
  starterPick: number;
}

export const DEFAULT_WEIGHTS: TasteWeights = {
  playtime: "log",
  topPlayed: null,
  steamWishlist: 1.0,
  want: 1.5,
  pass: -0.75,
  starterPick: 1.0,
};

/**
 * Your taste vector: the sum of the tag vectors of every game you've shown an opinion on,
 * each scaled by how strong that opinion is.
 *
 *   u = sum over played games of ln(1 + hours) * g
 *     + 1.0 * each Steam wishlist game + 1.5 * each want - 0.75 * each pass
 *     + 1.0 * each starter pick
 *
 * Games outside the catalog are skipped: we don't know their tags. A pass pushes tags
 * *down*, so a tag can end up negative ("you keep passing on Horror").
 */
export function buildTaste(
  catalog: Catalog,
  signals: Signals,
  weights: TasteWeights = DEFAULT_WEIGHTS,
): Taste {
  const taste: Taste = new Map();
  const add = (appid: number, weight: number) => {
    const game = catalog.byAppid.get(appid);
    if (!game || weight === 0) return;
    for (let i = 0; i < game.tagIds.length; i++) {
      const tag = game.tagIds[i]!;
      taste.set(tag, (taste.get(tag) ?? 0) + weight * game.scores[i]!);
    }
  };

  let played = signals.played.filter((p) => p.minutes > 0 && catalog.byAppid.has(p.appid));
  if (weights.topPlayed !== null) {
    played = [...played].sort((a, b) => b.minutes - a.minutes).slice(0, weights.topPlayed);
  }
  for (const { appid, minutes } of played) {
    add(appid, weights.playtime === "log" ? Math.log1p(minutes / 60) : 1);
  }
  for (const appid of signals.steamWishlist) add(appid, weights.steamWishlist);
  for (const appid of signals.wants) add(appid, weights.want);
  for (const appid of signals.passes) add(appid, weights.pass);
  for (const appid of signals.starterPicks) add(appid, weights.starterPick);
  return taste;
}

/** The length of a taste vector. Zero means we know nothing yet. */
export function norm(taste: Taste): number {
  let sum = 0;
  for (const w of taste.values()) sum += w * w;
  return Math.sqrt(sum);
}
