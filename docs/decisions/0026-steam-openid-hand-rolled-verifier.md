# 0026. Steam sign-in: a hand-rolled OpenID verifier, a one-time state, and an origin allowlist

- **Status:** Accepted
- **Date:** 2026-12-03

## Context

Steam's only sign-in for third-party sites is OpenID 2.0 ([steam-api.md](../steam-api.md#sign-in-through-steam-openid-20)). The browser goes to Steam's login page and comes back to us with a claim: "this is SteamID 7656119…". Anyone can type that URL by hand, so the claim proves nothing until Steam confirms its signature (`check_authentication`). Getting this wrong means anyone can sign in as anyone.

[0004](0004-accounts-guest-first-steam-optional.md) leaned towards hand-rolling the check, and our hashed-token sessions (`src/lib/session/`) already exist for guests.

## Options considered

**A. Hand-rolled verifier (chosen)**

- Pros: no dependency; every check is visible and has a unit test for the forged login it stops; strong interview material.
- Cons: we own security-critical code.

**B. The `openid` npm package**

- Pros: the spec is handled for us.
- Cons: old and barely maintained, does discovery we don't need, callback-style API.

**C. passport-steam or Auth.js**

- Pros: familiar names.
- Cons: brings its own session model, which fights our hashed-token sessions; Auth.js has no built-in Steam provider.

## Decision

Option A: `verifyLogin` in `src/lib/steam/openid.ts`, about 100 lines. Two routes use it: `GET /api/auth/steam` starts a login, and `GET /api/auth/steam/callback` finishes it.

**Every login must pass all of these, in this order** (cheap local checks first, so a forgery costs no call to Steam):

1. Every `openid.*` field appears exactly once. With duplicates, we might check one copy while Steam verifies the other.
2. `mode` is `id_res` (`cancel` means the person pressed Cancel), the namespace is OpenID 2.0, and `sig`, `signed` and `assoc_handle` are present.
3. `op_endpoint` is exactly `https://steamcommunity.com/openid/login`.
4. `return_to` is **exactly** the callback URL we sent, state included (see below).
5. `claimed_id` matches `^https://steamcommunity\.com/openid/id/(7656119\d{10})$`, and `identity` equals it.
6. `signed` covers `op_endpoint`, `claimed_id`, `identity`, `return_to`, `response_nonce` and `assoc_handle`.
7. The `response_nonce` is under 5 minutes old (1 minute of clock skew allowed).
8. Steam answers `is_valid:true` to `check_authentication` (a POST of the same fields, 8 s timeout). Steam also refuses a login it has verified before, which stops replays.

**Login CSRF: a one-time state.** Without it, an attacker could send you a link to a login they started with _their_ Steam account and sign you in as them. Then your swipes would land in their account. The start route puts a random 128-bit `state` in an HttpOnly cookie (`wd_steam_state`, path `/api/auth/steam`, 10 minutes) and in `return_to`, which Steam signs. The callback reads the cookie, deletes it (each state works once), and requires `return_to` to carry the same state.

**An origin allowlist.** `return_to` and `realm` are built from the request's origin, and an origin comes from headers the client controls. So it's only used if it's one of ours:

- `APP_ORIGIN`;
- Vercel's own `VERCEL_PROJECT_PRODUCTION_URL`, `VERCEL_BRANCH_URL` and `VERCEL_URL`, as https;
- outside production only, any loopback address over http (`localhost`, `127.0.0.1`, `[::1]`).

Anything else gets a 400. The origin is read from `Host` / `X-Forwarded-Host`, not `request.url`, because Next.js reports every loopback address as `localhost`; a browser on `127.0.0.1` would then come back to a host where its state cookie doesn't exist.

**Sessions.** A verified login gets a **new** session token, and the old one is deleted (session fixation defense). Sign-out is a Server Action (a POST that Next.js checks for same origin), so a link or image on another site can't sign you out. Steam gives us no token to store: we keep only the public SteamID64.

**Errors.** The log records the exact reason. The person sees one of four plain messages: cancelled, expired, refused, or Steam is down. A forger learns nothing about which check caught them.

## Consequences

- Each check has a unit test that forges the login it stops (`openid.test.ts`), and a browser test sends a forged login with a real state through the real route and sees it refused.
- Production needs `APP_ORIGIN` (or runs on Vercel, whose URLs are trusted automatically). Without it, sign-in answers 400, which is the safe failure.
- Every sign-in costs one call to Steam's OpenID endpoint. If Steam is down, nobody can sign in, but guests keep swiping.

## Revisit if

- Steam moves to OpenID Connect or OAuth for third-party sign-in. Then replace the verifier and keep the state and origin rules.
- A second sign-in method arrives (0004's "magic link"). Then the session code may be worth moving to a library.
