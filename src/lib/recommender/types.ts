/**
 * The shapes the recommender works on (ADRs 0006, 0032). Everything in src/lib/recommender
 * except catalog.ts and signals.ts is pure: no database, no clock, no Math.random. That's
 * what lets the live deck, the unit tests and the offline evaluation run the same code.
 */

/** One game, as the recommender sees it: a tag vector plus what the deck filters on. */
export interface GameVector {
  appid: number;
  /** The game's tags, and each tag's TF-IDF score (game_tags.score). Length 1 overall. */
  tagIds: number[];
  scores: number[];
  /** Review quality: the Wilson lower bound of the share of positive reviews, 0-1. */
  quality: number;
  /** Steam's 1-9 review scale; the deck only deals 7 (Positive) and up. */
  reviewScore: number;
  /** How many Steam reviews: how widely played it is. */
  reviewCount: number;
  /** 1 = most reviewed. Only the popular-games baseline in the evaluation uses it. */
  popularityRank: number | null;
}

/** The whole catalog in memory: about 8,000 games and 150,000 tag scores. */
export interface Catalog {
  games: GameVector[];
  byAppid: Map<number, GameVector>;
  tagNames: Map<number, string>;
}

/** Everything a person has told us about their taste. Appids may be outside the catalog. */
export interface Signals {
  /** Games they own and have played, with lifetime playtime. */
  played: { appid: number; minutes: number }[];
  /** Their Steam wishlist. */
  steamWishlist: number[];
  /** Right and left swipes in Wishdeck. */
  wants: number[];
  passes: number[];
  /** The "3 games you love" from the first visit (ADR 0023). */
  starterPicks: number[];
}

export const NO_SIGNALS: Signals = {
  played: [],
  steamWishlist: [],
  wants: [],
  passes: [],
  starterPicks: [],
};

/** A taste vector: tag id -> weight. Tags you've never touched are simply absent. */
export type Taste = Map<number, number>;

/**
 * Why a card was dealt, in tag names: a match ("Because you like A + B"), a hidden gem
 * (a match among the least-reviewed games) or a wildcard ("Something different: A + B").
 */
export interface Reason {
  kind: "match" | "gem" | "wildcard";
  tags: string[];
}

/** One dealt card. `reason` is null for a random card (a new guest with no signals). */
export interface Pick {
  appid: number;
  reason: Reason | null;
}

/** A source of random numbers in [0, 1). Tests pass a seeded one. */
export type Random = () => number;
