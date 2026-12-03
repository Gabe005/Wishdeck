# 0019. Rarity means obscurity; the review score becomes level stars

- **Status:** Accepted
- **Date:** 2026-11-30
- **Supersedes:** the "Rarity = review rating" rule in [0009](0009-visual-direction-collectible-card.md)

## Context

[0009](0009-visual-direction-collectible-card.md) made a card's rarity its Steam review rating: Overwhelmingly Positive was Holo, Very Positive was Gold, and so on. Two problems showed up once the deck was playable:

1. **Rarity carried almost no information.** The deck only deals well-reviewed games, so nearly every card was Gold or Holo. A tier that's always the same tier tells you nothing.
2. **It didn't match what "rare" means.** You pointed out that a rare card should be one _few people have_, so rarity should come from how few reviews a game has. For the score itself, you suggested a row of level stars like the ones on trading-card-game monster cards.

## Options considered

**A. Rarity by obscurity, review score as level stars (chosen)**

- ✅ Rarity becomes a discovery signal: a Holo is a well-liked game that few people have played. That's exactly what a recommendation app should celebrate.
- ✅ The score gets its own, more precise display (1–10 stars) instead of being squeezed into five tiers.
- ❌ "Common" now means "famous", which can feel backwards for a game like Stardew Valley. The badge and the legend have to explain it.
- ❌ Rarity is relative to our catalog. A game's tier can shift as the catalog grows.

**B. Keep rarity by rating; show the review count as text**

- ✅ No change to anything already built.
- ❌ Leaves problem 1 as it is: the deck stays a wall of Gold and Holo.

**C. A combined "hidden gem" score (high rating × few reviews)**

- ✅ One number that ranks the best obscure games first.
- ❌ Hard to explain on a card, and it mixes two things the card can show separately and honestly.

## Decision

**Rarity = how few people have reviewed the game, relative to the catalog.** Take the game's popularity rank (1 = most reviews) as a share of the catalog size, and cut it into five tiers (`RARITY_CUTOFFS` in `src/lib/cards/card.ts`):

| Share of catalog by review count | Rarity |
| -------------------------------- | ------ |
| The most-reviewed 25%            | Common |
| 25–50%                           | Bronze |
| 50–75%                           | Silver |
| 75–92%                           | Gold   |
| The least-reviewed 8%            | Holo   |

A game with no rank yet is Common.

**The review score becomes level stars:** % positive ÷ 10, rounded, from 1 to 10 (84% gives 8 stars, 97% gives 10). The stars are our own design, an ink-outlined five-point star filled with the accent red, not art copied from any card game. The real rating label and percentage still appear as text, as [0009](0009-visual-direction-collectible-card.md) requires.

**The deck draws from the whole catalog.** Before, the deck dealt only from the most-reviewed games, which would mean it never dealt a Holo. It now picks at random from every listed game rated Positive or better (`dealCards` in `src/lib/deck/deck.ts`), so pull rates match the catalog: about 1 card in 12 is a Holo. The Milestone 4 recommender replaces the random order but keeps the whole catalog as its pool.

## Consequences

- "Obscure" has a floor. The catalog only lists games with at least 500 reviews ([0014](0014-catalog-from-steam-getitems.md)), so even a Holo has been reviewed by hundreds of people. It's rare _here_, not unknown.
- Since the deck only deals well-rated games, most cards in the deck show 8–10 stars. The full 1–10 range appears on the `/design` specimen page and will appear on the want-list binder.
- The `/design` legend now reads "Rarity = how few people have reviewed it · stars = % positive", and the specimen shows one game from each share band.
- Rarity is judged on the server too, for the Holo XP bonus and the Holo Pull achievement ([0020](0020-game-feel-playmat-physics-sound-progression.md)), so a client can't claim a Holo it didn't draw.

## Revisit if

- The catalog grows a lot (for example after adding the 500–999-review games): check that the Holo share still feels rare but reachable.
- Testers read "Common" as "bad": rename the bottom tier (for example "Classic") rather than change the rule.
