# 0018. Keep sexual content out by default: two descriptors and one tag

- **Status:** Accepted
- **Date:** 2026-11-30
- **Supersedes:** the adult-only filter in [0014](0014-catalog-from-steam-getitems.md) (descriptor 3 only)

## Context

The catalog excluded only Steam's content descriptor **3 (Adult Only Sexual Content)**. While testing the deck in Milestone 2, a **hentai game reached the top of the deck**. Its descriptors were 1 (Some Nudity or Sexual Content) and 5 (General Mature Content), but its tags included "Sexual Content", "Nudity" and "Hentai". A portfolio project, and anyone trying it, should never see that by default.

An audit of the 8,198-game catalog (2026-11-30) measured each candidate rule:

| Rule                                                              | Games removed | Mainstream games caught                                     |
| ----------------------------------------------------------------- | ------------- | ----------------------------------------------------------- |
| Descriptor 4 (Frequent Nudity or Sexual Content)                  | 8             | none found                                                  |
| Tag "Hentai" (ID 9130), anywhere in the game's tags               | 257           | none found                                                  |
| Descriptor 1 (Some Nudity or Sexual Content)                      | 643           | The Witcher 3, Baldur's Gate 3, Cyberpunk 2077              |
| "Sexual Content"/"Nudity" in the top 5 tags                       | 286           | Cyberpunk 2077 (#3), GTA V, Stellar Blade                   |
| "Sexual Content"/"Nudity" in the top 2 tags (excluding the above) | 50            | GTA V, GTA: San Andreas, Catherine Classic, Dead or Alive 5 |

## Decision

Exclude a game if it has **descriptor 3 or 4**, or the **"Hentai" tag**. Descriptor 1 and the "Sexual Content"/"Nudity" tags alone don't exclude anything: too many acclaimed mainstream games carry them.

The rule lives in `DEFAULT_RULES` (`src/lib/catalog/normalize.ts`) and applies at ingestion. The next run delists anything that no longer qualifies.

## Consequences

- The first run under the new rule **delisted 259 games**. Afterwards no listed game carries the Hentai tag, and Baldur's Gate 3, Cyberpunk 2077, GTA V, The Witcher 3 and Catherine Classic are all still listed.
- The rule is a heuristic over community tags. A sexual game that's neither flagged by Steam nor tagged "Hentai" could still get through. The deck only draws from well-reviewed, popular games, which keeps that risk low, but it isn't zero.

## Revisit if

- Another explicit game appears: add its distinguishing tag after the same kind of audit.
- Signed-in adults want an opt-in for mature content. That would be a per-user setting, not a catalog change.
