# 0030. Sign-in lives in the HUD: Valve's button, then an avatar chip

- **Status:** Accepted
- **Date:** 2026-12-03

## Context

"Sign in through Steam" needs a home that's easy to find without getting in the way of swiping. The visual direction ([0009](0009-visual-direction-collectible-card.md), rule 5) says navigation stays plain and quiet. Valve's brand guidelines ask sites to use its official button image ([steam-api.md](../steam-api.md#sign-in-through-steam-openid-20)).

## Options considered

**A. The deck's HUD bar (chosen)**

- Pros: always findable, and quiet.
- Cons: the HUD is already busy on phones.

**B. The starter-picks screen**, as an alternative to picking 3 games

- Pros: catches people at the moment it helps most.
- Cons: another choice on a first screen that should stay simple.

**C. A binder footnote:** "Sign in to see which of these made it onto your Steam wishlist."

- Pros: shows the payoff in context.
- Cons: only people who open the binder see it.

**D. A sign-in card dealt in the deck**

- Pros: on-metaphor and memorable.
- Cons: interrupts swiping; a card that isn't a game can confuse; bends rule 5.

## Decision

Option A. `AccountHud` in `src/components/account/`:

- **Signed out:** Valve's own button (`sits_01.png`, 180 × 35), unchanged, hotlinked from Steam's CDN like the game art ([0015](0015-steam-art-from-steam-cdn.md)). It's a plain `<a href="/api/auth/steam">`, not a Next.js `<Link>`: the route sets a cookie, so it must never be prefetched.
- **Signed in:** a chip with your Steam avatar and persona name (the first letter when Steam has no usable avatar). It opens a small menu: who you're signed in as, when the library was last checked, any privacy issue with a link to the fix ([0028](0028-private-profiles-name-the-exact-setting.md)), **Refresh from Steam**, and **Sign out**. It's a disclosure button (`aria-expanded`); Escape and a click elsewhere close it.
- **Phones:** the HUD takes two rows, and the account stays at the right edge on either. Signed in, the chip shows just the avatar (the name stays for screen readers), so it fits in the row with the level and buttons, under the wordmark. Signed out, Valve's button keeps its full 180 × 35 size and doesn't fit beside them, so it moves up beside the wordmark instead. The menu opens leftwards from the right edge, so it always fits on screen. (At first the account took a third row of its own; that pushed the cards too far down a phone screen.)
- **The first-visit screen** has no HUD, so the same slot sits at the right of its header, next to the wordmark. That's still option A, the HUD's placement, not option B's "sign in instead of picking": the picks screen is unchanged otherwise. Without it, a Steam user on a new device would have to pick or skip 3 games before they could sign in, and signing in can skip the picks ([0029](0029-m3-deck-exclude-owned-seed-from-playtime.md)).
- Avatars are only shown from `https://*.steamstatic.com`. The profile data says where the image is, and we don't render an image from anywhere else.

## Consequences

- Sign-in is one click from anywhere you can swipe, and never interrupts a swipe.
- On phones the HUD takes two rows whether you're signed in or not, so the cards sit as high as they can.
- Valve's button is a raster image with its own colors; it stays as Valve made it rather than matching the table.

## Revisit if

- Few people sign in. Then try option C, which shows the payoff next to the binder.
- Valve changes its button guidelines or image URLs.
