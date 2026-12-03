# 0031. Testing sign-in: recorded Steam answers, seeded sessions, one real sign-in

- **Status:** Accepted
- **Date:** 2026-12-03
- **Refines:** [0024](0024-browser-tests-playwright-axe.md) for the sign-in flow

## Context

Playwright can't sign in to Steam for real: that would need a real password, typed into Steam's page, in a test. Yet sign-in is the most security-sensitive code in the app, and the import depends on Steam answers we don't control.

## Options considered

**A. Seeded sessions plus a real check (chosen)**

- Pros: no fake-login code ever ships.
- Cons: the browser tests skip Steam's real login page.

**B. A fake Steam server** (a fake OpenID and Web API, switched on by an environment variable)

- Pros: the browser test runs the whole redirect flow.
- Cons: a switch that, if it were ever set in production, would let anyone forge a sign-in, which is the exact bug verification exists to stop.

## Decision

Option A, in three layers:

1. **Unit tests against recorded Steam answers.**
   - `openid.test.ts` forges each kind of login that `verifyLogin` must refuse ([0026](0026-steam-openid-hand-rolled-verifier.md)), with Steam's `check_authentication` answer replaced by a stub.
   - `player.test.ts` runs the Web API client against responses recorded in the spike (`src/lib/steam/__fixtures__/`), anonymized to a fake SteamID.
   - `merge.test.ts`, `privacy.test.ts` and `import.test.ts` cover the pure rules.
2. **Browser tests from a seeded session** (`e2e/sign-in.spec.ts`, helpers in `e2e/steam.ts`). The test does what the callback does after Steam has vouched: it calls the real `signInWithSteam`, creates a session, and applies a recorded import (`applySteamSnapshot`), then drives the real pages. Test accounts use fake SteamIDs (`765611900000xxxxx`, never a real account) and are deleted after each test. The real routes are tested too: the start redirect and its state cookie, a callback without state, and a forged login with a real state that Steam refuses.
3. **One real sign-in by a person** at each milestone checkpoint, with their own Steam account, on the deployed preview.

Nothing in the app knows it's under test: no flag, no test route, no special SteamID.

## Consequences

- No code path can turn verification off, in any environment.
- Recorded responses can drift from Steam's real ones. Re-recording them means re-running the spike in [steam-api.md](../steam-api.md#player-endpoints-milestone-3) and replacing the personal fields with test values again.
- The redirect through Steam's real page is only covered by the human check. It's a few lines (`steamLoginUrl`) and is unit-tested.
- A wishlist response with items has never been seen live (the spike account's wishlist is empty). Its fixture follows Valve's documentation, and is marked as such.

## Revisit if

- Valve offers a test or sandbox login. Then add it to the browser tests.
- A real sign-in at a checkpoint fails where the tests passed. Then record the difference as a new fixture.
