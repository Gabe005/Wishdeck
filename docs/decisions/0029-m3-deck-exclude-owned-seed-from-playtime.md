# 0029. Milestone 3 deck: skip what you own, seed from what you play

- **Status:** Accepted. The seeding is superseded by [0032](0032-m4-recommender-in-typescript-weighted-sampling.md) (the recommender); excluding owned games stays.
- **Date:** 2026-12-03

## Context

Milestone 3 imports the Steam library, and its "done when" says the deck must visibly change after signing in with a public profile. The real recommender (playtime-weighted tag vectors, [0006](0006-recommender-tag-vectors.md)) is Milestone 4. Until then, the deck deals by similarity to the starter picks' tags ([0023](0023-onboarding-three-games-you-love.md)).

## Options considered

**A. Exclude + seed (chosen)**

- Pros: an immediate, visible change from a small edit to `dealCards`.
- Cons: an interim seeding formula that Milestone 4 replaces.

**B. Exclude only**

- Pros: the smallest change, nothing thrown away later.
- Cons: your taste doesn't move, so "noticeably more yours" is weak.

**C. The full taste vector now**

- Pros: no throwaway code.
- Cons: grows Milestone 3 a lot, blurs the milestone line, and muddies Milestone 4's before-and-after evaluation.

## Decision

Option A, in `src/lib/deck/deck.ts`:

- **Never deal a game you own or already have on your Steam wishlist.** `owned_games` and `steam_wishlist` join the existing "not swiped" filter. Dealing a game you already own is the clearest sign that a deck doesn't know you.
- **Seed the taste from your 10 most-played games** in our catalog (`LIBRARY_SEEDS`), added to the starter picks (a `UNION`, so both count).
- **Skip the starter picks** when the library has 3 or more played games in our catalog ([0027](0027-steam-import-screen-and-refresh.md)): your library says more than 3 picks would.
- The import screen says what changed in one sentence: "Your deck now skips the 1,204 games you own, and deals more games like the ones you've played most."

## Consequences

- Signing in visibly changes the deck, as the browser test checks. With everything else owned, only the unowned games can be dealt.
- Playtime only picks _which_ games seed the taste; it doesn't weight them yet. 600 hours and 6 hours count the same once both are in the top 10. Milestone 4 fixes that.
- Excluding owned games is permanent behavior, not interim. Only the seeding is replaced.

## Revisit if

- Milestone 4 lands its taste vector: supersede the seeding part of this record.
- People want to see owned games, for example to rate them. Then make the exclusion a setting.
