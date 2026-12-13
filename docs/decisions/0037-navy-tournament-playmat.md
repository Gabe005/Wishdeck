# 0037. Backgrounds: a navy tournament playmat under every page

- **Status:** Accepted
- **Date:** 2026-12-13
- **Refines:** [0020](0020-game-feel-playmat-physics-sound-progression.md) (the playmat), [0009](0009-visual-direction-collectible-card.md) (rule 4, colors from print)

## Context

You said the backgrounds looked "a bit bare" and asked for something more "gamery". The playmat from [0020](0020-game-feel-playmat-physics-sound-progression.md) was a near-black surface (`#141619`) with a felt texture at 5% strength and a thin border at 9%. On a real screen that reads as flat dark grey, and on a wide monitor everything outside the 420–720px content column was empty.

## Options considered

### Direction

**A. Printed tournament mat (chosen).** Colored felt plus the printing a real play mat has: a border, corner ornaments, ruler ticks and a big seal in the middle, with a few props (card backs, a die, counters) lying at the edges.

- Pros: builds on the playmat and card language already in [0009](0009-visual-direction-collectible-card.md) and [0020](0020-game-feel-playmat-physics-sound-progression.md); pure CSS and inline SVG, so nothing extra to download; text contrast stays under our control.
- Cons: static, so it adds "game" through decoration rather than motion.

**B. A wall of game art:** darkened, blurred Steam banners behind every page.

- Pros: says "games" at a glance, with real content.
- Cons: the look [0009](0009-visual-direction-collectible-card.md) rejected (per-image contrast problems, drifts toward generic glass); image downloads on every page; competes with the cards.

**C. Lamp light and drifting dust:** the same dark mat, with slowly moving dust and holo glints.

- Pros: atmospheric.
- Cons: it's motion that plays by itself, so it's off on your machine (reduce motion is on) unless you press ✦, and the page underneath stays bare.

**D. A scene per page:** felt for the deck, a wooden desk for the binder, a trophy shelf for the Gamer Type.

- Pros: the most variety.
- Cons: the most work, and the pages stop feeling like one app.

### Felt color

**A. Midnight navy (chosen).** The red accent, the gold and holo frames and the off-white card stock all stand out on it; it keeps the app dark.

**B. Card-table green.** The strongest "card table" signal, but next to the red accent buttons it reads as Christmas or casino.

**C. Oxblood.** Distinctive, but it fights the red accent, so the Want button and stamps would lose contrast.

**D. Keep charcoal.** The smallest change, but the color was part of why it looked bare.

## Decision

A navy tournament mat, drawn once by `src/components/site/Playmat.tsx` and rendered in the root layout (and in `global-error.tsx`, which replaces the layout). It is fixed to the viewport, so pages scroll over it like cards over a table. Pages are transparent over it.

| Layer           | What it is                                                                                                                                         |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Felt            | `--color-table` `#0f1a2e`, fine fiber noise, three broad dye patches, the lamp from above, a dark vignette                                         |
| Border          | A double rule inset 8px and 15px from the edges                                                                                                    |
| Ruler ticks     | Down both long edges: short every 16px, long every 80px (hidden under 600px wide)                                                                  |
| Corner brackets | One SVG, mirrored into the four corners                                                                                                            |
| Seal            | In the middle, under the play zone: a ring of ticks, "WISHDECK · DRAW · WANT · COLLECT", two card outlines and a four-point star, at 7.5% strength |
| Props           | Two card backs off the bottom-left, a die showing five and two counters top-right; only at 1100px and wider, where the sides are empty             |

- **The printing is a muted brass ink** (`rgb(214 184 120)`) at 7–24% strength, flat: no glow (rule 1 of [0009](0009-visual-direction-collectible-card.md)).
- **The props use the cards' own materials:** the deck's card back, card stock and ink for the die, the gold tier and the accent for the counters.
- **Nothing moves,** so there's nothing to switch off under reduced motion.
- **Decoration only:** `aria-hidden`, `pointer-events: none`, and the content always paints above it.
- `--color-table-raised` becomes `#18253d` to match, and the starter tray, the binder's empty overlay, the browser's theme color and the share image move to navy too. The binder itself stays charcoal: it's an object on the mat, not the mat.

## Consequences

- Chalk text on the table drops slightly in contrast: 13.7:1 at full strength (was 14.5:1), and the footer's 62% chalk is 6.0:1 (was 6.2:1). Everything still meets WCAG AA, and the axe browser tests check it.
- The inline SVG adds about 2 KB of HTML to every page.
- The deck's own zones (draw pile, play zone, binder slot) stay where they were, in the page; the mat's printing doesn't try to line up with them, so it works at every screen size.

## Revisit if

- The seal behind long text ever makes it harder to read: lower its strength or move it.
- Props at the edges get mistaken for something clickable.
