# 0012. The app is called Wishdeck

- **Status:** Accepted
- **Date:** 2026-11-30

## Context

The working folder is named `gameR`. The name should be easy to search for and remember, should fit the collectible-card direction ([0009](0009-visual-direction-collectible-card.md)), and can't use "Steam": Valve's branding rules don't allow implying affiliation.

## Options considered

| Name                  | For                                                                                   | Against                                                   |
| --------------------- | ------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| **Wishdeck** (chosen) | Wishlist + a deck of cards: says what it does, fits the card look, easy to search for | Says less about games specifically                        |
| Wantlist              | The collectors' term for cards you're hunting, and it doubles as a wishlist           | Reads flat to anyone who doesn't know card collecting     |
| Booster               | Every session could open a "booster pack" of 10 cards                                 | A common word, hard to find in a search                   |
| Holo                  | Short and very brandable                                                              | Almost impossible to search for; doesn't say what it does |
| gameR                 | Already the folder name; a pun on "gamer"                                             | Hard to search for; easy to misspell                      |

## Decision

**Wishdeck.**

## Consequences

- The GitHub repo, the package name and the production URL use `wishdeck`. The local folder can stay `gameR`, or be renamed whenever convenient.
- Before launch (M6): check for an existing product with the same name, and check domain availability (e.g. `.app`, `.gg`, `.com`).
- The footer carries the Valve disclaimer ([steam-api.md](../steam-api.md#branding-rules-we-follow)).

## Revisit if

- The name turns out to be taken by an existing product.
