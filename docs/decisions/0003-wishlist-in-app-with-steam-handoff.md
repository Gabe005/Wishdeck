# 0003. Swipe right saves to our own want list, with a one-click handoff to Steam

- **Status:** Accepted
- **Date:** 2026-11-30

## Context

The original idea was "swipe right and the game is added to your Steam wishlist". **Steam has no public API that lets another app add to a user's wishlist.** Sign in through Steam (OpenID 2.0) only tells us the user's SteamID. It grants no permission to act on their account. Reading a _public_ wishlist works fine; writing to one doesn't.

## Options considered

**A. Our own want list plus a Steam handoff screen (chosen)**
Right swipes go into a Wishdeck want list straight away. A "Send to Steam" screen goes through that list and opens each game's store page in one click, where you press "Add to your wishlist" yourself.

- Pros: fully within Steam's rules; swiping stays instant; right swipes feed the recommender either way.
- Cons: the last step on Steam is manual, one click per game.

**B. A companion browser extension**
A small Chrome extension running on `store.steampowered.com` under your own logged-in session adds queued games for you.

- Pros: true one-swipe wishlisting, and an impressive extra piece.
- Cons: a whole second project; fragile, because it depends on Steam's internal, undocumented store endpoints; a grey area under Steam's terms; desktop Chrome only.

**C. Open the Steam store page on every right swipe**

- Pros: trivial to build, and always correct.
- Cons: breaks the swiping flow; tiresome after about three swipes.

## Decision

Option A. The want list is a first-class feature (shown as a card binder), not a workaround.

```mermaid
flowchart LR
  S[Swipe right] --> W[(Wishdeck want list)]
  W --> R[Recommender learns]
  W --> H[Send to Steam screen]
  H -->|one click per game| P[Steam store page]
  P -->|you press Add to wishlist| SW[(Your Steam wishlist)]
  SW -->|next import reads it back| C[Card marked On Steam]
```

## Consequences

- The `wishlist_items` table tracks `sent_to_steam_at` (you clicked through) and `confirmed_on_steam_at` (the next import found the game in your Steam wishlist). That closes the loop, so the binder can show which games actually made it to Steam.
- The copy must be honest: the button says "Wishlist on Steam", never just "Wishlisted", until it's confirmed.
- Guests can use the want list too; it moves into their account when they sign in ([0004](0004-accounts-guest-first-steam-optional.md)).

## Revisit if

- Valve adds a way for third-party apps to request wishlist permission.
- We build option B as a stretch goal. It would sit next to option A, not replace it, since phones can't run extensions.
