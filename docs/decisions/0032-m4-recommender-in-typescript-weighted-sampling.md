# 0032. Milestone 4 recommender: score in TypeScript, evaluate on wishlist and library, deal by weighted sampling

- **Status:** Accepted
- **Date:** 2026-12-12
- **Refines:** [0006](0006-recommender-tag-vectors.md) (how the tag-vector recommender is built and measured)
- **Supersedes:** the seeding part of [0029](0029-m3-deck-exclude-owned-seed-from-playtime.md)

## Context

[0006](0006-recommender-tag-vectors.md) fixes the math: game tag vectors with IDF, a taste vector from playtime, wishlist, swipes and starter picks, cosine similarity nudged by review quality, and 2 wildcards per deck. It leaves three build choices open. The Milestone 3 deck already scores in a single Postgres query ([0029](0029-m3-deck-exclude-owned-seed-from-playtime.md)), so the first choice is whether to keep doing that.

## Options considered

### 1. Where the scoring runs

**A. In TypeScript, with the game vectors cached in server memory (chosen)**

- Pros: the scorer is a pure function, so the unit tests, the offline evaluation script and the live deck all run the same code; the reason chip falls out of the same dot product.
- Cons: a cold server instance loads about 160k `game_tags` rows first, and the cache has to expire so the nightly ingest shows up.

**B. Keep it in SQL**

- Pros: no cache, always fresh, a small change to `dealCards`.
- Cons: the math lives in SQL strings, the evaluation needs a database, and the chip is awkward to compute.

**C. Hybrid: SQL builds the candidates, TypeScript ranks them**

- Pros: no cache.
- Cons: the logic is split across two places, which makes it the hardest to explain.

### 2. What the offline evaluation holds out

**A. The Steam wishlist and the played library, as two separate tests (chosen)**

- Pros: two numbers; the library test still says something when a wishlist is small.
- Cons: games you already played are easier to predict than games you want, so the library number flatters the recommender. We report it, but the wishlist number is the headline.

**B. The wishlist only**, as 0006 first said. Pros: measures the real goal. Cons: a wishlist of about 30 games gives a noisy hit rate.

**C. Friends' profiles too.** Pros: not tuned to one person. Cons: needs their consent and their Steam IDs in a local file. Left for later.

### 3. How the deck picks its matched cards

**A. Weighted sampling from the top of the ranking (chosen)**

- Pros: the best matches come up most often, but a refresh doesn't deal the same 8 cards.
- Cons: tests need a seeded random number generator.

**B. The strict top 8.** Pros: deterministic. Cons: the deck feels samey until your swipes move the taste vector.

**C. Uniform from the top 400**, as Milestone 3 does. Pros: known behavior. Cons: the 400th match is as likely as the first, which blunts the recommender.

## Decision

1A, 2A and 3A.

## Consequences

- `src/lib/recommender/` holds pure functions (taste vector, score, sample, chip) with no database access; a thin loader reads the vectors and the user's signals.
- The vector cache lives per server instance and expires after a few hours, so a nightly ingest is picked up the same day.
- The evaluation script reports hit rate@50 for both held-out sets against the popular-games baseline, and the build guide records all four numbers.
- Tests seed the sampler, so a given seed always deals the same deck.

## Revisit if

- A cold start becomes noticeably slow as the catalog grows: precompute a compact vector file in the nightly ingest instead of reading `game_tags`.
- Friends offer their profiles: add them to the evaluation (2C).
