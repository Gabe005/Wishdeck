# 03. Sign in through Steam

> Milestone 3 · [Roadmap](../roadmap.md#m3-sign-in-through-steam--import) · [Steam API notes](../steam-api.md#player-endpoints-milestone-3) · Decisions: [0025](../decisions/0025-guest-merge-newest-swipe-wins.md)–[0031](../decisions/0031-testing-sign-in-seeded-sessions.md)

## Goal

At the end of this chapter, a guest can press Valve's "Sign in through Steam" button and come back as themselves:

1. **Signing in is safe.** Steam confirms every login, and a forged or replayed one is refused.
2. **Nothing is lost.** The swipes and binder cards made as a guest move into the account, even one that already has data from another device.
3. **The deck becomes yours.** Your library and Steam wishlist are imported: the deck stops dealing games you own, leans towards the games you play most, and skips the starter picks.
4. **"Sent" becomes "On Steam".** A binder card you sent to Steam is marked once the import finds it on your Steam wishlist.
5. **A private profile isn't a dead end.** Wishdeck names the exact Steam setting in the way and gives the steps to fix it.

## Concepts you need

**OpenID 2.0, in one paragraph.** Steam's sign-in for other sites. We send the browser to Steam's login page, with the URL to come back to (`return_to`). You log in there, on steamcommunity.com, so we never see your password. Steam sends the browser back with `openid.*` fields that say "this is SteamID 7656119…", plus a signature. It's not OAuth: we get an identity, not a token for your account.

**Why the claim must be verified.** The browser carries Steam's answer, so anyone can type it by hand with any SteamID. The signature is only checkable by Steam. So we send the fields back to Steam (`check_authentication`) and wait for `is_valid:true`. Skip that step, and anyone can sign in as anyone. That is the classic Steam login bug.

**Login CSRF.** A subtler attack: an attacker starts a sign-in with _their_ Steam account, stops before the last redirect, and sends you that link. You'd be signed in to their account, and your swipes would land there. The fix is a **state**: a random value we store in a cookie when _your_ browser starts a login, and put inside `return_to`. Steam signs `return_to`, so the state can't be swapped. A login that comes back without your state was started somewhere else, and it's refused.

**Session fixation.** If the session token stays the same across sign-in, someone who knew your guest token before sign-in would know your account's token after. So signing in always issues a **new** token and deletes the old one.

**Never trust the Host header alone.** `return_to` is built from the address the browser used, and that comes from request headers the client controls. So the address is used only if it's on our allowlist: `APP_ORIGIN`, Vercel's own deployment URLs, or (in development only) loopback.

**Silent failures.** Steam's Web API doesn't say "private". A hidden library answers `{}`, the same shape as an empty one would be if Steam sent nothing. Hidden playtime is every game at 0 minutes. The spike ([steam-api.md](../steam-api.md#telling-privacy-settings-apart)) found each case with a real account, and the code tells them apart.

**Last write wins.** Merging two copies of the same data needs a rule for conflicts. Ours: per game, the newest swipe wins, and the want list follows it ([0025](../decisions/0025-guest-merge-newest-swipe-wins.md)).

**Transactions and row locks.** The merge reads both sides and rewrites the account. If it failed halfway, you'd lose data, so it all runs in one transaction. Two imports at once could interleave their delete-and-insert, so each import first locks the user's row (`SELECT … FOR UPDATE`) and the second one waits.

**Work after the response.** Next.js `after()` runs code once the page has been sent. The deck uses it to re-import a day-old library in the background, so the visitor never waits for Steam.

## The sign-in, step by step

```mermaid
sequenceDiagram
  participant B as Browser
  participant S as Next.js server
  participant C as Steam OpenID login
  participant A as Steam Web API
  participant D as Postgres

  B->>S: GET /api/auth/steam
  S->>S: is this origin one of ours? (else 400)
  S-->>B: state cookie (HttpOnly, 10 min) + redirect to Steam,<br/>return_to = /api/auth/steam/callback?state=…
  B->>C: you log in on steamcommunity.com (we never see your password)
  C-->>B: redirect back with signed openid.* fields
  B->>S: GET /api/auth/steam/callback?state=…&openid.*
  S->>S: take the state cookie (once), then local checks:<br/>return_to, claimed_id, signed fields, nonce age
  S->>C: check_authentication: is this signature genuine?
  C-->>S: is_valid:true
  S->>D: one transaction: claim or merge the guest
  S->>D: new session token, old one deleted
  S-->>B: redirect to /import
  B->>S: importFromSteamAction()
  S->>A: GetPlayerSummaries, GetOwnedGames, GetWishlistItemCount (+ GetWishlist)
  A-->>S: profile, library + playtime, wishlist
  S->>D: replace owned_games + steam_wishlist, and "Sent" cards become "On Steam"
  S-->>B: what was read, what changes in the deck, any privacy fix
```

## Steps

### 1. Spike the player endpoints

Before any code, every endpoint was called for real with three accounts: fully public, public with hidden game details, and friends-only. The results are in [steam-api.md](../steam-api.md#player-endpoints-milestone-3). The responses, with personal fields replaced by test values, became the fixtures in `src/lib/steam/__fixtures__/`.

One gap: the spike's public account has an empty wishlist, so a wishlist _with items_ has never been seen live. Its fixture (`wishlist-documented-shape.json`) follows Valve's documentation; your real sign-in checks it (see "Verify it works").

### 2. The tables

Migration `0007` adds `owned_games` and `steam_wishlist`, and four `users` columns: `persona_name`, `avatar_url`, `steam_imported_at` and `steam_import` (what the last import could read).

```powershell
pnpm db:generate
pnpm db:migrate
```

The two new tables have no foreign key to `games`, because a library holds games outside our catalog too.

### 3. The verifier

[0026](../decisions/0026-steam-openid-hand-rolled-verifier.md): `verifyLogin` in `src/lib/steam/openid.ts`. Cheap local checks come first, then one call to Steam. Every check has a unit test that forges the login it stops.

### 4. The routes

- `GET /api/auth/steam` checks the origin, sets the state cookie and redirects to Steam.
- `GET /api/auth/steam/callback` takes the state (each one works once), verifies, signs in, replaces the session and goes to `/import`.
- `_state.ts` holds the cookie and origin helpers. The Valve button is a plain `<a>`, not `<Link>`: the route sets a cookie, so it must never be prefetched.

### 5. Signing in, and the merge

`signInWithSteam` (`src/lib/account/sign-in.ts`) handles every case, in one transaction: a new Steam account claims the guest row; an existing one gets the guest merged in by `planMerge` (`merge.ts`, pure). The session is replaced in `src/app/_lib/session.ts` (`startSession`), and signing out is a Server Action (`endSession`).

### 6. The import

[0027](../decisions/0027-steam-import-screen-and-refresh.md):

- `fetchSteamSnapshot` (`src/lib/steam/player.ts`) makes the 3–4 calls, validated with Zod. It stops after the profile if that's private, and only fetches the wishlist when the count says there's something on it.
- `applySteamSnapshot` (`src/lib/account/import.ts`) locks the user, replaces the library and wishlist, marks binder cards On Steam, and stores the report.
- `classify` and `privacyIssues` (`privacy.ts`) turn the snapshot into the four privacy cases ([0028](../decisions/0028-private-profiles-name-the-exact-setting.md)).

Three ways an import starts: the import screen after sign-in, "Refresh from Steam" (at most once a minute), and `after()` on the deck page when the last one is over a day old.

### 7. The screens

[0030](../decisions/0030-sign-in-in-the-hud-valve-button.md):

- `/import` (`ImportScreen`): reading → what was read → one sentence on the deck → privacy fixes → "Deal my deck". It also explains a failed sign-in: cancelled, expired, refused, or Steam down.
- `AccountHud`: Valve's button when signed out; your avatar chip and its menu when signed in. It sits in the deck's HUD, and at the right of the first-visit screen's header.

### 8. The deck and the binder

- [0029](../decisions/0029-m3-deck-exclude-owned-seed-from-playtime.md): `dealCards` never deals a game you own or have on your Steam wishlist, and seeds its taste from your 10 most-played catalog games as well as your picks.
- The binder shows **On Steam ✓** for confirmed cards, **Sent ✓** for cards sent but not yet seen on Steam.

### 9. Tests

[0031](../decisions/0031-testing-sign-in-seeded-sessions.md): unit tests against the recorded responses, and browser tests that start from a seeded session (`e2e/steam.ts`) with recorded imports. The real routes are tested too, including a forged login that Steam refuses. Nothing in the app knows it's being tested.

## Code walkthrough

Read in this order:

1. **`src/lib/steam/openid.ts`.** `verifyLogin` top to bottom is the security checklist below, in code. Then `trustedOrigin`.
2. **`src/lib/steam/openid.test.ts`.** Each test is a forged login and the reason it's refused.
3. **`src/app/api/auth/steam/`.** Both routes are under 35 lines: origin, state, verify, sign in, redirect.
4. **`src/lib/account/sign-in.ts`.** The table at the top lists every case; the code follows it.
5. **`src/lib/account/merge.ts`** and its tests. The merge rules, as a pure function.
6. **`src/lib/steam/player.ts`**, then **`src/lib/account/import.ts`.** Fetching, then storing: the row lock, replace-don't-merge, the On Steam update.
7. **`src/lib/account/privacy.ts`.** How "hidden" is told apart from "empty".
8. **`src/components/account/ImportScreen.tsx`.** Every state of one screen: reading, done, failed, private.
9. **`src/lib/deck/deck.ts`.** The two new `NOT EXISTS` filters and the `seeds` CTE.
10. **`e2e/steam.ts`** and **`e2e/sign-in.spec.ts`.** How a browser test signs in without Steam's login page.

## Security checklist

Each item says where it's enforced and what tests it.

| ✓   | Rule                                                                                          | Where                                                          | Tested by                               |
| --- | --------------------------------------------------------------------------------------------- | -------------------------------------------------------------- | --------------------------------------- |
| ✓   | Steam confirms every login (`check_authentication` answers `is_valid:true`)                   | `verifyLogin`                                                  | unit; e2e forged login                  |
| ✓   | `claimed_id` is a Steam identity URL (`7656119` + 10 digits), and `identity` equals it        | `verifyLogin`                                                  | unit                                    |
| ✓   | `return_to` is exactly our callback, with this browser's state                                | `verifyLogin`, callback route                                  | unit; e2e                               |
| ✓   | `op_endpoint` is Steam's login endpoint                                                       | `verifyLogin`                                                  | unit                                    |
| ✓   | The fields we rely on are covered by the signature                                            | `verifyLogin`                                                  | unit                                    |
| ✓   | Each `openid.*` field appears once                                                            | `verifyLogin`                                                  | unit                                    |
| ✓   | The nonce is under 5 minutes old; Steam refuses a login verified before                       | `verifyLogin`, Steam                                           | unit                                    |
| ✓   | Login CSRF: a one-time state, HttpOnly, scoped to `/api/auth/steam`, 10 minutes               | `_state.ts`                                                    | e2e (cookie set; missing state refused) |
| ✓   | Only our own origins build `return_to`; production needs `APP_ORIGIN` or Vercel's URLs        | `trustedOrigin`                                                | unit                                    |
| ✓   | Signing in issues a new session token and deletes the old one                                 | `startSession`                                                 | e2e (old guest token dead)              |
| ✓   | Signing out is a POST (Server Action)                                                         | `signOutAction`                                                | e2e                                     |
| ✓   | Session cookie: HttpOnly, Secure in production, SameSite=Lax; only the token's hash is stored | `src/app/_lib/session.ts`, `src/lib/session`                   | M2 tests                                |
| ✓   | The Steam API key stays on the server and out of git                                          | `getServerEnv`, `.gitignore`                                   | review; secret scan before each commit  |
| ✓   | Every Steam response is validated with Zod; every call has a timeout                          | `schemas.ts`, `player.ts`                                      | unit, with fixtures                     |
| ✓   | Avatars only from `https://*.steamstatic.com`                                                 | `safeAvatarUrl`                                                | unit                                    |
| ✓   | We store no password and no Steam token: only the public SteamID64 and public profile data    | schema                                                         | review                                  |
| ✓   | The person sees one of four plain errors; the exact reason only goes to the log               | `loginProblem`                                                 | unit                                    |
| ✓   | No test-only login path exists in the app                                                     | [0031](../decisions/0031-testing-sign-in-seeded-sessions.md)   | review                                  |
| ✓   | Our routes are rate-limited                                                                   | [0038](../decisions/0038-rate-limits-postgres-fixed-window.md) | unit, e2e                               |
| ☐   | `APP_ORIGIN` is set on Vercel for production                                                  | Vercel settings                                                | your step                               |

## Verify it works

```powershell
pnpm test        # 135 unit tests
pnpm e2e         # 24 browser runs: 12 tests × phone and desktop (needs .env.local)
pnpm build
```

The six sign-in tests, on a phone and on desktop:

- signing in with a public library changes what the deck deals, and signing out returns to a first visit;
- guest swipes survive signing in to an account that already has data;
- a private profile gets the steps to fix it, not an error;
- the start route redirects to Steam with a one-time state;
- a callback without a state is refused;
- a forged login with a real state is refused, because Steam won't vouch for it.

### Your step: one real sign-in

Browser tests can't use Steam's real login page, so the milestone checkpoint needs one real sign-in, with your own account ([0031](../decisions/0031-testing-sign-in-seeded-sessions.md)):

1. Check that `.env.local` has your `STEAM_API_KEY`.
2. Run `pnpm dev` and open <http://localhost:3000>. Press "Sign in through Steam" and log in on Steam's page.
3. On the import screen, check the counts against your Steam profile. If your Steam wishlist has games on it, this is also the first live check of the wishlist's shape: a mismatch shows "Steam didn't send your library just now", and the server log names the field.
4. Deal your deck: no game you own should come up.
5. In the binder, a card you sent to Steam and really wishlisted should now say **On Steam ✓**.
6. For production: set `APP_ORIGIN` to the site's address in Vercel's environment variables. Without it, sign-in answers 400 everywhere except Vercel's own URLs.

## What can go wrong

All of these happened while building this milestone:

| Symptom                                                                                 | Cause                                                                                                                                                                        | Fix                                                                                     |
| --------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| On `127.0.0.1`, the start route answered 400 ("untrusted origin http://localhost:3001") | Next.js reports every loopback address as `localhost` in `request.url`. In development, Steam would have sent you back to `localhost`, where your state cookie doesn't exist | Read the origin from `Host` / `X-Forwarded-Host`, and accept it only from the allowlist |
| A hidden library looks like an empty one                                                | `GetOwnedGames` answers `{}` with no error when "Game details" is private                                                                                                    | Tell `{}` (hidden) from `{ game_count: 0 }` (empty) in `fetchSteamSnapshot`             |
| A private profile showed "Library imported" over four zeros                             | The screen didn't know that nothing could be read                                                                                                                            | "Nothing imported yet", no stat sheet; a hidden part reads "Hidden", not 0              |
| The fix-it steps lost their numbers                                                     | The CSS reset sets `list-style: none` on every list                                                                                                                          | `list-style: decimal` on the steps                                                      |
| axe failed on contrast with the account menu open, and Sign out couldn't be clicked     | The menu shared a stacking level with the card stack, which painted over it                                                                                                  | Lift the HUD while its menu is open: `.bar:has([data-account-menu]) { z-index: 5 }`     |
| On a phone, the menu opened off the left edge of the screen                             | The chip wrapped to the start of a second row, and the menu opens leftwards from it                                                                                          | On phones the account gets its own row, at the right                                    |
| The phone chip was an empty pill                                                        | No avatar (Steam's was missing or not from steamstatic.com), and the name is hidden on phones                                                                                | The name's first letter on stock                                                        |
| Node warned "Calling client.query() when the client is already executing a query"       | `Promise.all` of queries inside a transaction, which is one connection                                                                                                       | Await them one after another                                                            |

## Interview talking points

- "Steam's sign-in is OpenID 2.0, where the browser carries the claim. So I treat it as untrusted: seven local checks, then Steam itself has to confirm the signature. Each check has a unit test that forges the login it stops, and a browser test sends a forged login through the real route."
- "Verifying the signature isn't enough. Without a state, someone could sign you in to _their_ account with a link: login CSRF. I put a one-time state in an HttpOnly cookie and inside the `return_to` that Steam signs."
- "I found that Next.js reports 127.0.0.1 as localhost, which broke sign-in locally. The tempting fix is to trust the Host header, but that's attacker-controlled. So the origin comes from the header only if it's on an allowlist of our own addresses."
- "Steam fails silently on private profiles: an empty object, or every game at 0 minutes. I spiked it with real accounts first, recorded the responses as fixtures, and the app names the exact setting to change instead of showing a generic error."
- "Merging a guest into an account is last-write-wins per game, as a pure function with tests, applied in one transaction. A failure halfway leaves both sides untouched."
- "The import never blocks sign-in. It runs on its own screen after the session exists, and a day-old library is refreshed with Next's `after()`, after the response is sent."
- "There's no test-only login in the app. Browser tests seed a session the way the callback would after Steam vouches, and a real sign-in is a human step at each checkpoint. A test switch that can forge logins is exactly the bug the verifier exists to stop."
