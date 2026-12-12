import { shuffle } from "@/lib/recommender/math";
import { isEligible, rank } from "@/lib/recommender/rank";
import { buildTaste, DEFAULT_WEIGHTS } from "@/lib/recommender/taste";
import type { Catalog, Random, Signals } from "@/lib/recommender/types";

/**
 * The offline evaluation (ADRs 0006, 0032): hide some games we know a person likes, rank
 * the catalog from everything else, and count how many hidden games land in the top 50.
 *
 * Two tests, run separately:
 * - **wishlist**: hide part of the Steam wishlist. The real goal: games you want but don't own.
 * - **library**: hide part of the played library. Easier (you already loved them), but a
 *   library is much bigger than a wishlist, so the number is steadier.
 *
 * Each test is 5-fold: the games are split into 5 groups and each group is hidden once, so
 * every game gets hidden exactly once and small wishlists still count every entry.
 */

/** A way of ordering the catalog for one person, best first. */
export type Ranker = (catalog: Catalog, signals: Signals, exclude: ReadonlySet<number>) => number[];

export const RANKERS: Record<string, { label: string; rank: Ranker }> = {
  recommender: {
    label: "Recommender (Milestone 4)",
    rank: (catalog, signals, exclude) =>
      rank(catalog, buildTaste(catalog, signals), { exclude }).map((s) => s.game.appid),
  },
  popular: {
    label: "Most popular games",
    rank: (catalog, _signals, exclude) =>
      catalog.games
        .filter((g) => isEligible(g, exclude))
        .sort((a, b) => (a.popularityRank ?? Infinity) - (b.popularityRank ?? Infinity))
        .map((g) => g.appid),
  },
  m3: {
    // The Milestone 3 deck (ADR 0029): your 10 most-played games and starter picks, each
    // counting the same, no wishlist, no swipes, no quality nudge, no popularity prior.
    label: "Milestone 3 seeding",
    rank: (catalog, signals, exclude) =>
      rank(
        catalog,
        buildTaste(
          catalog,
          { ...signals, steamWishlist: [], wants: [], passes: [] },
          { ...DEFAULT_WEIGHTS, playtime: "flat", topPlayed: 10 },
        ),
        { exclude, qualityWeight: 0, popularityWeight: 0 },
      ).map((s) => s.game.appid),
  },
  noPopularity: {
    // ADR 0006 as first written: taste x quality alone.
    label: "  without the popularity prior",
    rank: (catalog, signals, exclude) =>
      rank(catalog, buildTaste(catalog, signals), { exclude, popularityWeight: 0 }).map(
        (s) => s.game.appid,
      ),
  },
  flatPlaytime: {
    label: "  without playtime weighting",
    rank: (catalog, signals, exclude) =>
      rank(catalog, buildTaste(catalog, signals, { ...DEFAULT_WEIGHTS, playtime: "flat" }), {
        exclude,
      }).map((s) => s.game.appid),
  },
  noQuality: {
    label: "  without the quality nudge",
    rank: (catalog, signals, exclude) =>
      rank(catalog, buildTaste(catalog, signals), { exclude, qualityWeight: 0 }).map(
        (s) => s.game.appid,
      ),
  },
};

export type HeldOut = "wishlist" | "library";

export interface EvalInput {
  catalog: Catalog;
  signals: Signals;
  /** Every game they own, played or not: never recommended unless it's being hidden. */
  owned: number[];
  heldOut: HeldOut;
  rankers?: string[];
  folds?: number;
  /** "Top N": a hidden game counts as found if it ranks this high. */
  at?: number;
  random: Random;
}

export interface EvalResult {
  /** Hidden games in the catalog (games outside it can't be ranked by anyone). */
  hidden: number;
  /** How many of those the deck could never deal (rated below Positive). */
  ineligible: number;
  /** Per ranker: how many hidden games it found in its top N. */
  hits: Record<string, number>;
}

export function evaluate({
  catalog,
  signals,
  owned,
  heldOut,
  rankers = Object.keys(RANKERS),
  folds = 5,
  at = 50,
  random,
}: EvalInput): EvalResult {
  const pool =
    heldOut === "wishlist"
      ? signals.steamWishlist.filter((a) => catalog.byAppid.has(a))
      : signals.played
          .filter((p) => p.minutes > 0 && catalog.byAppid.has(p.appid))
          .map((p) => p.appid);
  const result: EvalResult = {
    hidden: pool.length,
    ineligible: pool.filter((a) => !isEligible(catalog.byAppid.get(a)!, new Set())).length,
    hits: Object.fromEntries(rankers.map((r) => [r, 0])),
  };

  const shuffled = shuffle([...new Set(pool)], random);
  for (let f = 0; f < folds; f++) {
    const hidden = new Set(shuffled.filter((_, i) => i % folds === f));
    if (hidden.size === 0) continue;
    // Everything we'd know if these games were truly unknown: drop them from every signal,
    // or a "want" swipe on a hidden wishlist game would leak the answer.
    const keep = (a: number) => !hidden.has(a);
    const visible: Signals = {
      played: signals.played.filter((p) => keep(p.appid)),
      steamWishlist: signals.steamWishlist.filter(keep),
      wants: signals.wants.filter(keep),
      passes: signals.passes.filter(keep),
      starterPicks: signals.starterPicks.filter(keep),
    };
    const exclude = new Set(
      [
        ...owned,
        ...visible.steamWishlist,
        ...visible.wants,
        ...visible.passes,
        ...visible.starterPicks,
      ].filter(keep),
    );
    for (const name of rankers) {
      const top = RANKERS[name]!.rank(catalog, visible, exclude).slice(0, at);
      result.hits[name]! += top.filter((a) => hidden.has(a)).length;
    }
  }
  return result;
}
