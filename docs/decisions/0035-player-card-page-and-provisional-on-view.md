# 0035. The player card lives at /me, reached from your level; provisional types are worked out on view

- **Status:** Accepted
- **Date:** 2026-12-13
- **Refines:** [0034](0034-m5-gamer-type-scored-rules-stored-results.md) (when a guest's type is worked out, and where the card lives)

## Context

The first Milestone 5 pull request shipped the engine only: features, scoring, copy and tests. Finishing it needs the parts a person sees: where the card lives, how people find it, and when a guest's provisional type is worked out. [0034](0034-m5-gamer-type-scored-rules-stored-results.md) said "recomputed on each import and after the guest's swipes", which would put two extra queries on every swipe.

## Options considered

### 1. When a provisional type (from swipes) is worked out

**A. After every swipe** (as 0034 first said)

- Pros: the stored row is always current.
- Cons: two more queries on the hottest path in the app, for a page most swipes never lead to.

**B. When the card page is opened (chosen)**

- Pros: nothing added to swiping; each visit reflects every swipe so far. Provisional types can't be shared, so nothing outside the page needs the row to stay put.
- Cons: the page does the work (two queries, a few milliseconds of scoring).

A library type stays as 0034 decided: worked out at each import and stored, so a shared link doesn't change between imports.

### 2. How people find the card

**A. A new button in the HUD.** Cons: the HUD is already full on a phone (level, sound, motion, account).

**B. The level chip becomes the link (chosen)**

- Pros: no new control; "your level" and "your player card" are the same idea, so the link is where people already look at their progress. A 30-swipe achievement ("Read the Room") announces the provisional type through the existing toast and says where it is.
- Cons: less obvious than a labelled button; the toast carries the discovery.

**C. A third zone on the playmat**, next to the deck pile and binder. Cons: crowds the play zone on small screens.

### 3. Fonts for the share image

Satori reads TTF, OTF and WOFF, but `next/font` serves WOFF2. **Copy the three typefaces as WOFF into `assets/fonts/` (chosen)**, from Fontsource, with their OFL licences. The alternative, Next's built-in Geist, would make the preview look like a different product.

## Decision

1B, 2B, 3 as above. The page is `/me` (the path [architecture.md](../architecture.md) planned) and shared cards are `/t/<code>`. A shared page is marked `noindex`, and an unknown or withdrawn code shows the same "This card isn't shared" page, so nobody can tell which codes once existed.

## Consequences

- `typeForCard` reads the stored type for a library and works out a provisional one on each visit; `computeGamerType` runs after each Steam import, outside the import's transaction so a failure can't undo the import.
- A type that turns provisional (the library went private) loses its share link.
- The words are rebuilt from the stored features on every render, so a copy fix reaches every card, including shared ones.

## Revisit if

- People don't find the card: add a labelled entry to the HUD or the binder.
- The page gets slow for very large libraries: store provisional types too, but refresh them in the background (`after()`), not on the swipe.
