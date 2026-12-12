import { RARITY_CUTOFFS } from "@/lib/cards/card";
import { shuffle } from "@/lib/recommender/math";
import { isEligible, rank, reasonTags, topTags, type Scored } from "@/lib/recommender/rank";
import { norm } from "@/lib/recommender/taste";
import type { Catalog, GameVector, Pick, Random, Taste } from "@/lib/recommender/types";

/** Out of every 10 cards, 2 are wildcards (ADR 0006, section 4). */
export const WILDCARD_SHARE = 0.2;

/**
 * And 1 is a hidden gem (ADR 0033): your best taste match among the least-reviewed games,
 * the Gold and Holo tiers, ranked without the popularity prior. The prior makes the deck
 * accurate; this slot keeps rare pulls (and discovery) in it.
 */
export const GEM_SHARE = 0.1;

/** The share of the catalog, by review count, that a gem must sit beyond: Gold or rarer. */
export const GEM_MIN_OBSCURITY = RARITY_CUTOFFS.gold;

/** The matched cards are drawn from this many of the best matches (ADR 0032). */
export const MATCH_POOL = 300;

/**
 * How sharply the draw favors the best matches. A game whose score is TEMPERATURE lower
 * than another's is e (about 2.7) times less likely to be drawn. Lower = closer to "always
 * the top 8"; higher = closer to "any of the 300".
 */
export const TEMPERATURE = 0.03;

/** A wildcard must be this good: a Wilson lower bound of 80% positive. */
export const WILDCARD_MIN_QUALITY = 0.8;

/**
 * A tag counts as one you "haven't tried" while its taste weight, either way, is within
 * this share of your strongest tag's. A tag you keep passing on goes clearly negative, so
 * it isn't "untried": wildcards don't deal what you've already turned down.
 */
export const UNTRIED_SHARE = 0.05;

export interface DealInput {
  catalog: Catalog;
  taste: Taste;
  /** Appids not to deal: owned, swiped, on a wishlist, already in the browser's hand. */
  exclude: ReadonlySet<number>;
  limit: number;
  random: Random;
}

/**
 * Deal a hand. Out of 10: 7 of your best matches (drawn at random, weighted by score),
 * 1 hidden gem, and 2 wildcards from tags you haven't explored. With no taste yet (a
 * brand-new guest), every card is a random Positive-or-better game, as in Milestone 2.
 */
export function deal({ catalog, taste, exclude, limit, random }: DealInput): Pick[] {
  if (limit <= 0) return [];
  if (norm(taste) === 0) {
    const eligible = catalog.games.filter((g) => isEligible(g, exclude));
    return sampleUniform(eligible, limit, random).map((g) => ({ appid: g.appid, reason: null }));
  }

  const wildcardCount = Math.round(limit * WILDCARD_SHARE);
  const gemCount = Math.round(limit * GEM_SHARE);
  const picks: Pick[] = [];
  const taken = new Set(exclude);
  const take = (game: GameVector, reason: Pick["reason"]) => {
    picks.push({ appid: game.appid, reason });
    taken.add(game.appid);
  };

  const ranked = rank(catalog, taste, { exclude }).filter((s) => s.score > 0);
  for (const s of sampleByScore(
    ranked.slice(0, MATCH_POOL),
    limit - wildcardCount - gemCount,
    random,
  )) {
    take(s.game, { kind: "match", tags: reasonTags(catalog, taste, s.game) });
  }

  for (const s of sampleByScore(
    hiddenGems(catalog, taste, taken).slice(0, MATCH_POOL),
    gemCount,
    random,
  )) {
    take(s.game, { kind: "gem", tags: reasonTags(catalog, taste, s.game) });
  }

  // Wildcards fill the rest, including any slots a thin pool couldn't fill.
  for (const game of sampleUniform(
    wildcards(catalog, taste, taken),
    limit - picks.length,
    random,
  )) {
    take(game, { kind: "wildcard", tags: topTags(catalog, game) });
  }

  // Still short (a tiny test catalog, or you've swiped nearly everything): any eligible game.
  if (picks.length < limit) {
    const rest = catalog.games.filter((g) => isEligible(g, taken));
    for (const game of sampleUniform(rest, limit - picks.length, random)) take(game, null);
  }
  return shuffle(picks, random);
}

/**
 * Your best matches among the Gold and Holo tiers, by taste and quality alone: the
 * popularity prior would bury exactly these games.
 */
export function hiddenGems(catalog: Catalog, taste: Taste, exclude: ReadonlySet<number>): Scored[] {
  const size = catalog.games.length;
  return rank(catalog, taste, { exclude, popularityWeight: 0 }).filter(
    (s) => s.score > 0 && (s.game.popularityRank ?? 0) / size > GEM_MIN_OBSCURITY,
  );
}

/**
 * Draw `count` games without replacement, each with probability rising with its score:
 * the "Gumbel top-k" trick. Give every game a key of score / temperature plus random
 * Gumbel noise, then keep the `count` highest keys. It's exactly the same as drawing one
 * at a time with weights e^(score / temperature), removing each pick from the pot.
 */
export function sampleByScore(pool: Scored[], count: number, random: Random): Scored[] {
  return pool
    .map((s) => ({
      s,
      key: s.score / TEMPERATURE - Math.log(-Math.log(random() || Number.MIN_VALUE)),
    }))
    .sort((a, b) => b.key - a.key)
    .slice(0, count)
    .map((k) => k.s);
}

/** Well-reviewed games whose two defining tags are ones you haven't explored. */
export function wildcards(
  catalog: Catalog,
  taste: Taste,
  exclude: ReadonlySet<number>,
): GameVector[] {
  let strongest = 0;
  for (const w of taste.values()) strongest = Math.max(strongest, w);
  const untried = (tag: number) => Math.abs(taste.get(tag) ?? 0) < strongest * UNTRIED_SHARE;
  return catalog.games.filter((game) => {
    if (!isEligible(game, exclude) || game.quality < WILDCARD_MIN_QUALITY) return false;
    const defining = game.tagIds
      .map((id, i) => ({ id, score: game.scores[i]! }))
      .filter((t) => catalog.tagNames.has(t.id))
      .sort((a, b) => b.score - a.score)
      .slice(0, 2);
    return defining.length > 0 && defining.every((t) => untried(t.id));
  });
}

function sampleUniform<T>(items: readonly T[], count: number, random: Random): T[] {
  return shuffle([...items], random).slice(0, Math.max(0, count));
}
