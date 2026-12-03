# 0021. The want list is a 9-pocket binder, with a "Wishlist on Steam" button on each card

- **Status:** Accepted
- **Date:** 2026-12-03
- **Refines:** [0003](0003-wishlist-in-app-with-steam-handoff.md) (how the handoff screen works) and [0009](0009-visual-direction-collectible-card.md) (which promised a binder page)

## Context

[0003](0003-wishlist-in-app-with-steam-handoff.md) decided that swiping right saves to our own want list, because Steam has no API that lets another app add to your wishlist. The last step happens on Steam: you open the game's store page and press "Add to your wishlist" yourself. Milestone 2 needed two things built on top of that: a page to see the want list, and the way you hand each game to Steam.

## Options considered

### How the want list looks

**A. A 9-pocket binder (chosen):** mini cards in 3×3 plastic sleeves, one binder page at a time, turned like a real binder.

- ✅ What [0009](0009-visual-direction-collectible-card.md) promised. It keeps the collectible-card idea going past the deck, and it screenshots well.
- ❌ Paging is one more interaction than scrolling.

**B. A scrolling card grid.** ✅ Simplest; quick to skim. ❌ Loses the binder idea and looks like any shop grid.

**C. A compact list.** ✅ Densest, best past 100 games. ❌ The least "collectible" feel.

### How a game is handed to Steam

**A. A guided queue:** a focused screen goes through unsent games one at a time.

- ✅ The fastest way through 20 games.
- ❌ A separate screen to build and keep in sync.

**B. A button on each binder card (chosen):** "Wishlist ↗" under every card, and a "Sent" mark once clicked.

- ✅ Simple, always visible, no extra screen.
- ❌ Tedious for many games at once, and easy to lose your place.

**C. Both.** ✅ Covers batches and one-offs. ❌ The most UI to build and test.

## Decision

**A binder (`/binder`), with a per-card button.**

- **Pages of 9 pockets.** Turn a page with the arrows, ← →, or by dragging it sideways. A page turns around the binder's spine with a paper sound; under reduced motion it fades instead.
- **Sorting:** Newest, Rarest (rarest tier first, the least-reviewed first inside a tier), Cheapest (free first) and Best deal (biggest discount). Sorting and paging are pure functions (`src/lib/binder/sorting.ts`), so the browser re-sorts without asking the server, and they're unit-tested.
- **"Wishlist ↗" under each card** opens the game on Steam ([0022](0022-open-games-steam-app-first.md)) and stamps the card **Sent**. `wishlist_items.sent_to_steam_at` keeps the time of the first click. As [0003](0003-wishlist-in-app-with-steam-handoff.md) requires, the copy never claims a game is wishlisted: it says "Sent" until a Steam import (Milestone 3) finds the game in your Steam wishlist, then "On Steam".
- **Tapping a card pulls it out of its sleeve** onto its back ([0020](0020-game-feel-playmat-physics-sound-progression.md)), with two buttons: **Remove** and **Wishlist on Steam**. Remove needs a second tap within 3 seconds. A removed game becomes a pass, so the deck doesn't deal it again; XP isn't taken back, because the swipe did happen.
- **The way in** is the Binder slot on the playmat. If a swipe is still being saved, the link waits for it before opening the binder, because the binder is rendered on the server.
- A footnote explains why "Wishlist" opens Steam instead of just wishlisting.

## Consequences

- Sending 20 games to Steam takes 20 clicks, each opening a tab or the Steam app. That's the cost of option B.
- "Sent" only means "you clicked". Until Milestone 3 imports the Steam wishlist, Wishdeck can't know whether you actually pressed Steam's button.
- The mini card (`src/components/card/MiniCard.tsx`) became a shared component; the onboarding picker uses it too ([0023](0023-onboarding-three-games-you-love.md)).
- Browser testing found a race (logged in [0024](0024-browser-tests-playwright-axe.md)): opening the binder right after a swipe could show it without the new card. The Binder link now waits for pending saves.

## Revisit if

- People send many games at once and find it tedious: add the guided queue (option A) next to the buttons.
- Want lists grow past ~100 games: add a compact list view for skimming.
