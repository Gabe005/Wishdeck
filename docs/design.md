# Design system

Wishdeck looks like a collectible card game played on a table: printed card stock, metallic rarity frames, a navy tournament playmat, a vinyl binder. This page records the pieces that make that look, so new screens stay consistent. The decisions behind it are in ADRs [0009](decisions/0009-visual-direction-collectible-card.md) (cards, plus the **rules against slop** every screen is checked against), [0019](decisions/0019-rarity-by-obscurity-and-level-stars.md) (rarity and stars), [0020](decisions/0020-game-feel-playmat-physics-sound-progression.md) (playmat, physics, sound) [0021](decisions/0021-binder-and-per-card-steam-handoff.md) (binder) and [0037](decisions/0037-navy-tournament-playmat.md) (the navy mat).

Every token lives in `src/app/globals.css`. The live specimen is at **`/design`**.

## Color

Print colors, not screen colors: off-white stock, near-black ink, one red accent ink, metallic tier colors. Dark mode means cards on a dark table, never inverted cards.

| Token                  | Value     | Used for                                     | Contrast                                      |
| ---------------------- | --------- | -------------------------------------------- | --------------------------------------------- |
| `--color-stock`        | `#f3ede2` | Card faces, light text on the table          |                                               |
| `--color-stock-shade`  | `#e4d9c6` | Stat blocks, tag chips, Common strip         |                                               |
| `--color-ink`          | `#1b1915` | Text on cards                                | 14.9:1 on stock                               |
| `--color-ink-soft`     | `#48443d` | Secondary text on cards                      | 8.3:1 on stock                                |
| `--color-accent`       | `#c8422b` | Big type, fills: Want button, stamps, badges | 4.2:1 on stock: **large text and fills only** |
| `--color-accent-deep`  | `#a3321d` | Small red text and small red pills           | 5.9:1 on stock                                |
| `--color-table`        | `#0f1a2e` | The playmat: navy felt                       |                                               |
| `--color-table-raised` | `#18253d` | Buttons and panels on the mat                |                                               |
| `--color-chalk`        | `#e9e4da` | Text on the mat                              | 13.7:1 on table                               |

WCAG AA asks for 4.5:1 for normal text and 3:1 for large text (24px, or 19px bold). The browser tests enforce this ([0024](decisions/0024-browser-tests-playwright-axe.md)). The accent was too faint for small text, which is why `--color-accent-deep` exists.

## Type

Three typefaces with distinct jobs, the "Poster" pairing chosen side by side on `/design` (`src/app/fonts.ts`):

| Token            | Typeface                  | Job                                                             |
| ---------------- | ------------------------- | --------------------------------------------------------------- |
| `--font-display` | Big Shoulders (800, opsz) | Titles, buttons, big numbers. Always uppercase.                 |
| `--font-sans`    | Public Sans               | Body text, descriptions, notes.                                 |
| `--font-mono`    | IBM Plex Mono (400–600)   | Numbers, serials, labels. Uppercase, letter-spaced 0.08–0.18em. |

Inside cards, sizes are in **container units** (`cqw`, `cqi`: 1% of the card's own width), so a card scales as one object, from a 74px binder pocket to a full-size deck card.

## Rarity materials

Each tier sets three custom properties on `[data-rarity]`: `--frame` (the card border), `--strip` (the price strip) and `--tier-bg` (badges, icons). Rarity means how few people reviewed the game ([0019](decisions/0019-rarity-by-obscurity-and-level-stars.md)):

| Tier   | Share of catalog  | Material                                                              |
| ------ | ----------------- | --------------------------------------------------------------------- |
| Common | most-reviewed 25% | Dark card-stock frame                                                 |
| Bronze | 25–50%            | Bronze gradient                                                       |
| Silver | 50–75%            | Silver gradient                                                       |
| Gold   | 75–92%            | Gold gradient                                                         |
| Holo   | least-reviewed 8% | Iridescent gradient that drifts slowly; it stops under reduced motion |

The tier is always written on the card too: color never carries meaning alone.

**Level stars** show % positive reviews, out of 10: a row of our own five-point stars, ink-outlined and filled with the accent. A star group is `role="img"` with a label like "9 of 10 stars".

## Anatomy of a card

| Part          | Shows                                                                    |
| ------------- | ------------------------------------------------------------------------ |
| Title + stars | Name (display face) and level stars                                      |
| Art window    | Steam banner, then screenshots cycling on the top card; the rarity badge |
| Tag chips     | The 3 most _distinctive_ tags (highest TF-IDF), not the most-voted       |
| Flavor box    | Steam's short description, then the review label, % positive and count   |
| Price strip   | Price in the tier's foil; a discount shows the old price and a red pill  |
| Foot          | Serial number (popularity rank / catalog size) and the wordmark          |

The **mini card** (binder pockets, the starter picker) keeps the frame, art, name, stars, tier and price.

## Surfaces

- **Playmat** (`src/components/site/Playmat.tsx`, [0037](decisions/0037-navy-tournament-playmat.md)): under every page, fixed to the viewport. Navy felt with fiber noise, dye patches, a lamp from above and a vignette. Printed in brass ink at 7–24%: a double border, ruler ticks, corner brackets and a seal in the middle. On screens 1100px and wider, two card backs, a die and two counters lie at the edges. The deck page adds its own zones: draw pile, play zone, Binder slot.
- **Card back** (`src/components/deck/card-back.module.css`): the same frame, a stat sheet on the stock.
- **Binder** (`src/components/binder/`): vinyl cover, three metal rings, a page of 9 clear sleeves with a glossy streak.
- **Player card** (`src/components/gamer-type/`): always the Holo material, at 400px. Three stat tiles where a game card has art, the hand-written copy in the flavor box, and the modifier in the foil price strip. A provisional card carries a red PROVISIONAL stamp low on the card, never across the name. Under it, raised panels as on the import screen. The share image is a flat print of the same card ([0034](decisions/0034-m5-gamer-type-scored-rules-stored-results.md)).
- **Messages on the table** (`src/components/states/`, Milestone 6): for every dead end (an error, a 404, a deck that ran out or lost the connection). A mono uppercase kicker, a big condensed title in stock ("Misdeal", "No answer"), at most two short sentences in chalk, one filled accent action and at most one outlined one. Written as what happened and what to do, never blaming the visitor.
- **Notices** (Milestone 6): the achievement toast's shape for things that went wrong, on plain stock with an ink edge and an ink "!" instead of the gold edge and star, so bad news never looks like a reward.
- **Footer** (`src/components/site/`): mono 11px chalk at 62% on the table (6.0:1), under every page, below the mat.
- **Import screen** (`src/components/account/`): chalk text straight on the mat, one stock-colored stat sheet like a card's back, and privacy fixes on a raised panel with numbered steps. No sheet of zeros when nothing could be read ([0028](decisions/0028-private-profiles-name-the-exact-setting.md)).

## Controls

- **Tactile buttons:** raised on a hard 4–5px shadow that collapses as the button moves down when pressed. Primary actions are filled with the accent and have a darker red shadow.
- **Pills:** mono uppercase, a 1px chalk outline; the active one is filled with stock.
- **Focus:** every control shows a 2–3px accent outline on keyboard focus (`:focus-visible`), offset so it never touches the control.
- **Touch targets:** at least 30px tall (WCAG 2.2 asks for 24px); the main actions are 46–56px.
- **Sign in through Steam:** Valve's own button image, unchanged ([0030](decisions/0030-sign-in-in-the-hud-valve-button.md)). Signed in, it becomes a round chip: the Steam avatar (or the name's first letter on stock) and the name, which phones hide visually. A small accent dot means Steam is hiding something. The chip's menu is a raised panel above everything on the mat.

## Motion

Springs with mass, nothing floaty (rule 7 of [0009](decisions/0009-visual-direction-collectible-card.md)). Values in the code:

| Motion                       | Value                                                           | Where           |
| ---------------------------- | --------------------------------------------------------------- | --------------- |
| Snap back after a short drag | spring stiffness 380, damping 17, mass 0.8 (a slight overshoot) | `StackCard.tsx` |
| Cards restacking             | spring 420 / 34 / 0.9                                           | `StackCard.tsx` |
| Card flip to its back        | spring 240 / 24 / 0.9, rotateY −105° → 0                        | `CardBack.tsx`  |
| Binder page turn             | spring 140 / 20 around the spine; leaving page 0.42 s ease-in   | `Binder.tsx`    |
| Swipe thresholds             | 110 px of travel or a 650 px/s flick; 90 px up flips            | `StackCard.tsx` |
| Drag rotation                | up to 18° at 320 px, in the direction set by where you grabbed  | `StackCard.tsx` |

**Reduced motion** ([0020](decisions/0020-game-feel-playmat-physics-sound-progression.md)):

- Motion you cause yourself (a card following your finger) always runs.
- Motion that plays by itself (throws, flips, deals, page turns, sparkles, the holo drift, cycling art) follows the system setting by default. The ✦ button in the HUD overrides it, for Wishdeck only.

## Sound

Nine short sounds, synthesized with the Web Audio API (no audio files), master volume 0.22, muted with the HUD button or **M** (`src/lib/sfx/sfx.ts`):

tick (crossing the swipe line) · deal · want (stamp + chime) · pass (whoosh) · flip · page (binder) · holo · level up · achievement.

## Accessibility rules

- Contrast meets WCAG AA (table above). Never put text straight on banner art.
- A labelled group of icons is `role="img"`, never a bare `aria-label` on a `<span>`.
- Anything visually behind the top card is `inert`, so Tab and screen readers skip it.
- A control's spoken name contains its visible text. Prefer naming by content over `aria-label`.
- Every screen is scanned by axe in the browser tests; critical and serious findings fail the build ([0024](decisions/0024-browser-tests-playwright-axe.md)).
