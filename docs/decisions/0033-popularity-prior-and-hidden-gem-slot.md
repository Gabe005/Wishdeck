# 0033. A popularity prior for accuracy, a hidden-gem slot for discovery, the reason printed on the card

- **Status:** Accepted
- **Date:** 2026-12-12
- **Refines:** [0006](0006-recommender-tag-vectors.md) (scoring and the deck's mix)

## Context

The first offline evaluation of the recommender as [0006](0006-recommender-tag-vectors.md) describes it (taste × quality) **lost to "just show the most popular games"**: hiding part of a real played library, the popular list found 17.1% of the hidden games in its top 50, and the recommender 10.4%.

The recommendations did fit the player (Monster Hunter: World, The Witcher 3 and Tales of Arise for a Tekken, Skyrim and JRPG player). The gap was **popularity**. The middle of that library ranks #443 of 7,939 games by review count, but the middle of the recommender's top 50 ranked #1,764. Tag similarity treats a game with 300 reviews and one with 300,000 the same, while people mostly play and want games that many others play.

Fixing that pulls against [0019](0019-rarity-by-obscurity-and-level-stars.md): rarity means obscurity, and a Holo card is a hidden gem. Measured over 300 simulated hands for the same player, Holo cards made up 2.8% of the deck without a popularity term and 1.6% with one, and none of those were taste matches. (Milestone 2's random deck: about 8%.)

Separately, the reason ("Because you like Roguelike + Co-op") needed a place on screen.

## Options considered

### Accuracy against discovery

**A. A popularity prior, plus one hidden-gem slot per 10 cards (chosen)**

- Pros: beats the baseline clearly on the library test (23.8% against 17.1%) and keeps rare pulls meaningful; the trade-off between accuracy and discovery is made on purpose and is easy to explain.
- Cons: a third kind of card and reason; the prior's strength was tuned on one person's profile.

**B. The prior alone**

- Pros: the simplest, with the best accuracy numbers.
- Cons: Holo pulls nearly vanish, which undercuts rarity-as-obscurity.

**C. No prior, as 0006 first said**

- Pros: the most discovery.
- Cons: loses to the popular baseline, so Milestone 4's "done when" fails.

### Where the reason goes

**A. Printed in the card's text box, like a trading card's reminder text (chosen)**

- Pros: it travels with the card and fits the printed look ([0009](0009-visual-direction-collectible-card.md)).
- Cons: the description loses a line (4 to 3).

**B. A dealer's note on the mat, under the stack.** Pros: the card design is untouched. Cons: easy to miss, and it competes for height on phones.

**C. On the card's back.** Pros: no clutter. Cons: most people would never see it.

## Decision

Option A for both.

- **Score:** $\text{score}(g) = \cos(u, g) \times (0.6 + 0.4\,q_g) \times p_g^{\,2}$, where $p_g = \ln(1 + \text{reviews}_g) / \ln(1 + \text{the most reviews of any game})$, between 0 and 1. The exponent 2 is `POPULARITY_WEIGHT` in `src/lib/recommender/rank.ts`. Exponents of 1 to 4 were tried; 2 is where the gains level off (16.2%, 23.8%, 24.9%, 25.8%), so a stronger push toward famous games buys little.
- **The hand:** 7 matches, 1 hidden gem, 2 wildcards. The gem is your best match among the Gold and Holo tiers (the least-reviewed 25% of the catalog), ranked **without** the prior, drawn the same weighted way as the matches.
- **The reason:** one italic line at the top of the text box. "Because you like **A + B**", "Hidden gem for fans of **A + B**", or "Something different: **A + B**". When both tags won't fit on one line (46 characters), it names only the stronger one, rather than cutting a word off.

## Consequences

- The evaluation script reports the recommender with and without the prior, so the effect stays visible.
- A guest with no signals still gets a random deck, with no prior and no reasons.
- The binder and search results never show a reason: only dealt cards have one.

## Revisit if

- More profiles join the evaluation (friends who opt in) and a different exponent wins across them.
- People say the deck feels like "the Steam front page": weaken the prior or add a second gem.
