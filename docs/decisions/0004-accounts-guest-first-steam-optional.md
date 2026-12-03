# 0004. Guests can swipe immediately; Sign in through Steam is optional

- **Status:** Accepted. The "skip duplicates" merge rule is superseded by [0025](0025-guest-merge-newest-swipe-wins.md).
- **Date:** 2026-11-30

## Context

A recruiter should be swiping within seconds, even without a Steam account. But a Steam library (with playtime) is by far the best signal for recommendations, so signing in should feel clearly worth it.

## Options considered

**A. Guest first, Steam optional (chosen)**

- Pros: no friction for a demo; anyone can try it; signing in is an upgrade, not a gate.
- Cons: guest swipes must be merged into the account at sign-in; guests start with a weak taste signal.

**B. Steam sign-in required**

- Pros: the simplest data model; the best recommendations from the first swipe.
- Cons: anyone without Steam can't try it; private profiles still need a fallback anyway.

**C. Our own accounts (email/Google) with Steam linked as a data source**

- Pros: works for people who don't use Steam; shows full auth work.
- Cons: the most auth code, plus password resets and email verification, and more security to own.

## Decision

Option A.

- **First visit:** the server creates an anonymous `users` row (`steam_id` is null) and sets a signed session cookie. Everything is stored server-side, so the recommender works the same way for guests and members.
- **Cold start:** a short onboarding asks you to pick at least 3 tags (e.g. "Roguelike", "Cozy", "Open World") or to search for a few favorite games. Those picks seed the taste vector. Skipping is allowed; the deck then starts popular and varied.
- **Sign in through Steam:** OpenID 2.0, verified with Steam on every login ([steam-api.md](../steam-api.md#sign-in-through-steam-openid-20)).
- **Merging:** if this SteamID is new, we attach it to the current guest row. If it already has an account, we move the guest's swipes and want list into that account, skip duplicates, and delete the guest row.
- **Private profiles:** if the library comes back empty, we show how to make "Game details" public and keep using swipes in the meantime.

## Consequences

- We store no passwords and no Steam tokens, only the public SteamID64. Little to leak.
- Guest rows pile up, so a cleanup job deletes guests that have been inactive for 30 days.
- The login library choice is left for Milestone 3. Current lean: hand-roll the OpenID check (about 60 lines, and very educational) and use a small signed-cookie library, since Auth.js has no built-in Steam provider.

## Revisit if

- People without Steam want saved progress across devices. Then add email "magic link" login as a second sign-in method.
