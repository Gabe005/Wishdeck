/**
 * Small math helpers for the recommender: review quality, and a seeded random number
 * generator so a test (or the evaluation) can deal the same deck twice.
 */

/**
 * The Wilson lower bound (ADR 0006): the share of positive reviews we can be 95% sure of,
 * given how many reviews there are. 3 of 3 positive -> 0.44, 48,000 of 50,000 -> 0.96, so a
 * game with three happy reviewers never outranks one with fifty thousand.
 */
export function wilsonLowerBound(positive: number, total: number, z = 1.96): number {
  if (total <= 0) return 0;
  const p = positive / total;
  const z2 = z * z;
  const centre = p + z2 / (2 * total);
  const margin = z * Math.sqrt((p * (1 - p) + z2 / (4 * total)) / total);
  return Math.max(0, (centre - margin) / (1 + z2 / total));
}

/** Quality from what the catalog stores: a rounded % positive and a review count. */
export function qualityOf(reviewPct: number, reviewCount: number): number {
  return wilsonLowerBound((reviewPct / 100) * reviewCount, reviewCount);
}

/**
 * Mulberry32: a tiny, fast seeded generator. Not for anything secret, just repeatable
 * shuffles. The same seed always gives the same sequence.
 */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Fisher-Yates, in place. */
export function shuffle<T>(items: T[], random: () => number): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [items[i], items[j]] = [items[j]!, items[i]!];
  }
  return items;
}
