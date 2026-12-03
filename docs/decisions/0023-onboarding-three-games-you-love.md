# 0023. First visit: pick 3 games you love; their tags seed the deck

- **Status:** Accepted
- **Date:** 2026-12-03
- **Builds on:** [0006](0006-recommender-tag-vectors.md) (tag vectors) and [0019](0019-rarity-by-obscurity-and-level-stars.md) (dealing from the whole catalog)

## Context

Until the recommender arrives (Milestone 4), the deck was random. The roadmap's Milestone 2 goal is that the first deck isn't random: a newcomer tells us something about their taste in a few seconds, and the deck reflects it.

## Options considered

**A. "Pick 3 games you love" (chosen):** a grid of well-known games plus a search box; the picks' tags seed the deck.

- ✅ Visual and fun.
- ✅ A game carries a richer taste signal than a tag name: Hollow Knight implies Metroidvania, Souls-like, Hand-drawn and Difficult all at once.
- ❌ Needs a game search, and someone with niche taste has to search.

**B. Pick tags you like** (3+ chips from ~24 genres).

- ✅ Quickest to build; 10 seconds to complete.
- ❌ Feels like a form, and "Souls-like" means nothing to some people.

**C. Games, then confirm the tags they imply.** ✅ Most accurate start. ❌ Two steps before the first swipe.

**D. No onboarding.** ✅ Zero friction. ❌ The first deck stays random, and the Milestone 2 goal isn't met.

## Decision

### The picker (`src/components/onboarding/StarterPicks.tsx`)

- A first-time visitor gets the picker on `/` instead of the deck. The grid shows the **30 most-reviewed games** as mini cards, the ones most people know.
- **Search** covers the whole catalog. Every word must appear in the name, in any order ("witcher 3" finds "The Witcher 3: Wild Hunt"), most-reviewed first, 12 results. It's a plain `ILIKE` with `%` and `_` escaped; at about 8,000 games it needs no index.
- **Exactly 3 picks.** A tray at the bottom shows them, and "Deal my deck" turns on at 3. **Skip** deals random cards.
- **Picking again:** the binder has "Pick your 3 favorite games again". The picker comes back pre-filled, and skipping keeps the old picks.

### Storage

- A `starter_picks` table (user, game).
- `users.onboarded_at`, set when someone picks or skips (migration 0006). The migration backfilled guests who had already swiped, so nobody mid-deck was sent to the picker.

### Dealing the deck (`dealCards` in `src/lib/deck/deck.ts`)

All in one SQL query:

1. **Taste vector:** sum the picks' TF-IDF tag scores, tag by tag.
2. **Match:** each eligible game's score is the dot product: for every tag it shares with you, its score × yours. Distinctive tags (Souls-like) outweigh common ones (Action), because TF-IDF already weights them that way.
3. **Each deal of 10:** 7 cards drawn at random from the **400 best matches**, plus 3 **wildcards** from the whole catalog. Random draws from a pool, rather than the top 7 matches, keep decks varied. The wildcards keep surprises, and Holos, coming.
4. The picks themselves are never dealt.

A real run on 2026-12-03 picked Stardew Valley, Terraria and Hollow Knight. It dealt TUNIC, Salt and Sanctuary, Cave Story+, Graveyard Keeper 2, Sandustry, Potion Craft and Friendly Fire, plus three wildcards, in 447 ms.

## Consequences

- A newcomer sees one screen before the deck. Skip keeps that to one tap for anyone who just wants to swipe.
- The picks only shape the _temporary_ order. In Milestone 4, the recommender folds them into the full taste vector, with your swipes, library and wishlist.
- Popularity doesn't affect the matched draw, so rarity pull rates stay close to the catalog's.
- The search has no typo tolerance: "witchr" finds nothing.

## Revisit if

- Searches often come up empty: add trigram matching (`pg_trgm`) for typo tolerance.
- Many people skip: try showing the deck first and asking for picks after a few swipes.
