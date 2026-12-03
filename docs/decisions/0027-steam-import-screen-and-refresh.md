# 0027. Importing from Steam: a short import screen, a daily background refresh

- **Status:** Accepted
- **Date:** 2026-12-03

## Context

After Steam confirms who you are, Wishdeck reads your profile, your library with playtime, and your Steam wishlist. That takes 3 or 4 Web API calls and 2–4 seconds ([steam-api.md](../steam-api.md#player-endpoints-milestone-3)). Steam's API is sometimes slow or down. The library also changes over time, so it needs refreshing.

## Options considered

**A. A short import screen (chosen)**

- Pros: the first deck is already personalized; a slow or down Steam can't break sign-in; a natural place to explain a private profile ([0028](0028-private-profiles-name-the-exact-setting.md)).
- Cons: one more screen, and a 2–4 s wait, once.

**B. In the background**

- Pros: no waiting.
- Cons: the first cards aren't personalized and change under you; needs polling; harder to test.

**C. Inside the sign-in redirect**

- Pros: the least code.
- Cons: a blank 2–4 s wait on a redirect, and a Steam API timeout fails the whole sign-in.

## Decision

Option A, plus two ways to refresh:

- **Sign-in finishes at once.** The callback only verifies, merges and starts the session, then redirects to `/import`.
- **`/import` runs the import while you watch:** "Reading your Steam library", then what it read (games owned, hours played, Steam wishlist, binder cards now On Steam), one sentence on what changes in your deck, and any privacy fixes. "Deal my deck" goes back to the deck. If Steam doesn't answer, sign-in has already worked: the screen says so and offers "Check again".
- **"Refresh from Steam"** in the account menu runs the same import, at most once a minute (`REFRESH_COOLDOWN_MS`). It spends our API key's calls.
- **A background refresh** when the last import is over 24 hours old (`IMPORT_MAX_AGE_MS`). The deck page schedules it with Next.js `after()`, so it runs after the page has been sent and you never wait for it. An atomic claim (`UPDATE … WHERE imported_at is null or older than 24 h`) means two tabs can't both start one.

**What an import does** (`applySteamSnapshot`, one transaction, the user's row locked `FOR UPDATE` so imports never interleave):

- **Steam is the source of truth.** `owned_games` and `steam_wishlist` are replaced, not merged. A part that turned private is forgotten rather than kept from last time.
- Binder cards found on the Steam wishlist get `confirmed_on_steam_at` once: "Sent" becomes **On Steam** ([0021](0021-binder-and-per-card-steam-handoff.md)).
- Owned and wishlisted games are stored even when they aren't in our catalog (no foreign key to `games`), so counts are right and the next catalog update can use them.
- With 3 or more played games in our catalog, the first-visit starter picks are skipped ([0029](0029-m3-deck-exclude-owned-seed-from-playtime.md)).
- The summary (`users.steam_import`, a small JSON report) is stored for the account menu and the privacy messages.

**Calls to Steam** use the existing Zod-validated client: 8 s timeout, at most 2 attempts, the API key only on the server. The wishlist items are only fetched when the count says there are some.

## Consequences

- A broken Steam API makes the import screen say so; it never breaks sign-in or the deck.
- A day-old library is good enough for a discovery app; anyone who just bought something can press Refresh.
- One more page (`/import`) to design and test, which also hosts the login error messages.

## Revisit if

- Imports get slow for huge libraries (tens of thousands of games). Then stream the screen's numbers in, or move the import to a queue.
- Steam's rate limit (about 100,000 calls a day per key) gets close. Then lengthen the 24 hours or the cooldown.
