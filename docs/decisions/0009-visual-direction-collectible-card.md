# 0009. Visual direction: collectible trading cards

- **Status:** Accepted. The "Rarity = review rating" rule is superseded by [0019](0019-rarity-by-obscurity-and-level-stars.md).
- **Date:** 2026-11-30

## Context

The app must not look like generic AI-generated UI ("slop"): purple gradients, glassy blobs, emoji icons, identical rounded cards in the default font. It needs one strong idea that makes it recognizable in a single screenshot, and that idea should carry _information_, not just decoration.

## Options considered

**A. Collectible card (chosen):** every game is a trading card, and your Gamer Type is your own player card.

- Pros: one concept ties the whole app together and screenshots well; it fits the swipe deck naturally (a deck _is_ cards).
- Cons: needs restraint to keep it from turning kitschy.

**B. Art-driven cinematic:** the UI takes its colors from each game's banner, over huge blurred art.

- Pros: every card feels different.
- Cons: per-game contrast problems; easily slides into the generic glass look.

**C. Game-magazine editorial:** a 90s magazine score box, condensed headlines, halftone.

- Pros: very distinctive.
- Cons: dense typography is hard to fit on small screens.

## Decision

Option A, with these rules.

### Anatomy of a card

| Card element     | What it shows                                                   |
| ---------------- | --------------------------------------------------------------- |
| Art window       | The game's Steam banner                                         |
| Frame / rarity   | Its Steam review rating (below)                                 |
| Foil price strip | The current price; a discount shows the original struck through |
| Type line        | Its top 3 user tags, e.g. ROGUELIKE · DECKBUILDING · STRATEGY   |
| Flavor text      | Steam's short description                                       |
| Serial number    | Its popularity rank in our catalog, e.g. #0417 / 15,000         |
| Reason chip      | Why it's in your deck ([0006](0006-recommender-tag-vectors.md)) |

### Rarity = review rating

| Steam rating               | Rarity | Treatment                                      |
| -------------------------- | ------ | ---------------------------------------------- |
| Overwhelmingly Positive    | Holo   | Animated foil sheen that follows tilt and drag |
| Very Positive              | Gold   | Gold frame                                     |
| Positive / Mostly Positive | Silver | Silver frame                                   |
| Mixed                      | Bronze | Bronze frame                                   |
| Mostly Negative and below  | Common | Plain card stock                               |

The real label and percentage are **always shown as text** too. The metaphor adds meaning and never replaces information.

### The rest of the app speaks the same language

- **Deck:** a stack of cards on a table. Dragging tilts the card, and a WANT or PASS stamp inks in once you pass the swipe threshold.
- **Want list:** a 9-pocket binder page. "Send to Steam" pulls cards out of their sleeves one by one.
- **Gamer Type:** your own holo player card with stat bars, shareable as an image.

### Rules against slop (every screen gets checked against these)

1. No purple-to-blue gradients, glass blobs or glowing neon borders.
2. No emoji as icons. One small, consistent icon set in the card language (stamp, sleeve, foil).
3. No default font stack. Three typefaces with distinct jobs: a condensed display face for titles, a sturdy sans-serif for text, a monospace for numbers and serials. Picked in M2 from real side-by-side samples.
4. Colors come from print, not screens: off-white card stock, near-black ink, metallic tier colors and one accent ink. Dark mode means cards on a dark table, not inverted cards.
5. The metaphor lives in the cards and the binder only. Navigation, settings and forms stay plain and quiet.
6. Real content in every mockup and screenshot: no lorem ipsum, no stock "gamer" art.
7. Motion has weight: springs with mass, nothing floaty. Everything respects the reduced-motion setting.
8. Not a dating-app reskin: no flame icons, no pink-orange gradients, no "It's a match!" screen.

## Consequences

- The frame has to work with _any_ Steam banner, so M2 tests the card against 50 random banners before we commit.
- Accessibility: text never sits directly on banner art; contrast meets WCAG AA; the foil effect is decoration only, and turns off under reduced motion.
- `docs/design.md` (M2) records the tokens, the typefaces, the rarity colors and the motion values, so the system stays consistent.

## Revisit if

- User testing shows the metaphor gets in the way of quickly reading a card.
