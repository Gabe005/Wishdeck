import { norm } from "@/lib/recommender/taste";
import type { Catalog, GameVector, Taste } from "@/lib/recommender/types";

/** How far review quality can move a score (ADR 0006, section 3): 0.6 + 0.4 x quality. */
export const QUALITY_WEIGHT = 0.4;

/** The deck only deals games rated Positive (7) or better. */
export const MIN_REVIEW_SCORE = 7;

/**
 * How strongly widely played games are favored (ADR 0033): the score is multiplied by
 * popularity^POPULARITY_WEIGHT, where popularity = ln(1 + reviews) / ln(1 + the most
 * reviews of any game), from 0 to 1. People mostly play and want games many others play;
 * without this, the evaluation showed "just show popular games" beating taste alone.
 */
export const POPULARITY_WEIGHT = 2;

export interface Scored {
  game: GameVector;
  /** cos(u, g): how closely the game's tags line up with yours, -1 to 1. */
  similarity: number;
  /** similarity x (0.6 + 0.4 x quality) x popularity^2: what the deck ranks by. */
  score: number;
}

/**
 * cos(u, g) = (u . g) / (|u| |g|). Game vectors already have length 1, so it's the dot
 * product over the tags the game has, divided by the length of your taste.
 */
export function similarity(taste: Taste, tasteNorm: number, game: GameVector): number {
  if (tasteNorm === 0) return 0;
  let dot = 0;
  for (let i = 0; i < game.tagIds.length; i++) {
    const w = taste.get(game.tagIds[i]!);
    if (w !== undefined) dot += w * game.scores[i]!;
  }
  return dot / tasteNorm;
}

export interface RankOptions {
  /** Appids never to rank: owned, already swiped, already in the deck... */
  exclude?: ReadonlySet<number>;
  qualityWeight?: number;
  popularityWeight?: number;
  minReviewScore?: number;
}

/** Whether the deck may deal this game at all. */
export function isEligible(
  game: GameVector,
  exclude: ReadonlySet<number>,
  minReviewScore = MIN_REVIEW_SCORE,
): boolean {
  return game.reviewScore >= minReviewScore && !exclude.has(game.appid);
}

/**
 * Score every eligible game and sort, best first. About 8,000 games x 20 tags: a few
 * milliseconds, so it runs on every deal with no precomputed index.
 */
export function rank(catalog: Catalog, taste: Taste, options: RankOptions = {}): Scored[] {
  const exclude = options.exclude ?? new Set<number>();
  const qualityWeight = options.qualityWeight ?? QUALITY_WEIGHT;
  const popularityWeight = options.popularityWeight ?? POPULARITY_WEIGHT;
  const tasteNorm = norm(taste);
  const mostReviews = Math.log1p(catalog.games.reduce((m, g) => Math.max(m, g.reviewCount), 1));
  const scored: Scored[] = [];
  for (const game of catalog.games) {
    if (!isEligible(game, exclude, options.minReviewScore)) continue;
    const sim = similarity(taste, tasteNorm, game);
    const quality = 1 - qualityWeight + qualityWeight * game.quality;
    const popularity =
      popularityWeight === 0 ? 1 : (Math.log1p(game.reviewCount) / mostReviews) ** popularityWeight;
    scored.push({ game, similarity: sim, score: sim * quality * popularity });
  }
  return scored.sort((a, b) => b.score - a.score || a.game.appid - b.game.appid);
}

/**
 * The reason chip (ADR 0006, section 5): the tags that add the most to u . g. Each shared
 * tag contributes (your weight) x (the game's score); the two biggest positive ones win.
 * Tags without a name are skipped, so the chip never says "Tag 4182".
 */
export function reasonTags(catalog: Catalog, taste: Taste, game: GameVector, count = 2): string[] {
  const contributions: { name: string; value: number }[] = [];
  for (let i = 0; i < game.tagIds.length; i++) {
    const id = game.tagIds[i]!;
    const name = catalog.tagNames.get(id);
    const value = (taste.get(id) ?? 0) * game.scores[i]!;
    if (name && value > 0) contributions.push({ name, value });
  }
  return contributions
    .sort((a, b) => b.value - a.value)
    .slice(0, count)
    .map((c) => c.name);
}

/** A game's own most distinctive named tags, highest score first. */
export function topTags(catalog: Catalog, game: GameVector, count = 2): string[] {
  return game.tagIds
    .map((id, i) => ({ name: catalog.tagNames.get(id), score: game.scores[i]! }))
    .filter((t): t is { name: string; score: number } => Boolean(t.name))
    .sort((a, b) => b.score - a.score)
    .slice(0, count)
    .map((t) => t.name);
}
