# 0038. Rate limits: a fixed-window counter in Postgres, by session or address

- **Status:** Accepted
- **Date:** 2026-12-14
- **Follows up:** [0036](0036-m6-two-prs-neon-branch-ci-throttled-speed-test.md) (Milestone 6, where rate limiting was planned and not built), [0008](0008-hosting-vercel-neon.md) (free Vercel and Neon plans)

## Context

Milestone 6 launched without rate limiting. Both hosts are on free plans, which stop rather than bill when a quota runs out, so the risk isn't a bill: it's a script hammering `swipeAction` or `moreCardsAction` until Vercel's function time or Neon's compute hours are gone and the app is down for everyone until the month resets. The only limit in place was on Steam imports: one a minute per account ([0027](0027-steam-import-screen-and-refresh.md)).

What needs a limit: the Server Actions in `src/app/actions.ts` (each is a POST anyone can send) and the API routes in `src/app/api/`: Steam sign-in start and callback, card details, the health check. Who to count: the person's user ID when the request carries a valid session, otherwise the client's address, from the first entry of `x-forwarded-for` (Vercel's edge sets that header and overwrites whatever the client sent).

## Options considered

**A. A counter table in the existing Neon database (chosen).** One row per key; each hit is a single atomic upsert that bumps the count or restarts it when the window has passed.

- Pros: shared by every serverless instance, so the limit is the limit; no new service, account or API key; the rules are plain functions with unit tests; an action over the limit can return a "slow down" answer the page shows in its own style.
- Cons: one extra database round trip (a few milliseconds) on every limited call; a migration; old rows need clearing; a request over the limit still starts a function and touches the database, so it protects the expensive work, not the invocation itself.

**B. Vercel Firewall rate-limit rules.** Configured in the Vercel dashboard, matching `/api/*` paths or the `Next-Action` header.

- Pros: no code; refused requests never start a function or reach the database.
- Cons: the configuration lives outside the repository, unreviewed and untested; address only, so everyone behind one network shares a limit; plan limits on rules; the browser gets a bare 429, which the deck can only show as "lost the connection".

**C. An in-memory counter in each function instance.**

- Pros: free and instant.
- Cons: every instance and every cold start has its own counts, so a script spread over several instances gets several times the limit. The weakest protection of the three.

**D. Upstash Redis (`@upstash/ratelimit`).**

- Pros: built for exactly this, fast, sliding windows.
- Cons: a new external service, account and two secrets to manage, with its own free-tier command quota. Not worth it at this size.

## Decision

Option A, chosen at review on 2026-12-14.

- **Fixed windows**, aligned to the clock. A burst across a window's edge can briefly reach twice the limit; the job is protecting quotas, not metering people, so the simplest window wins.
- **One row per key** in `rate_limits` (`key`, `window_start`, `hits`). The key is a SHA-256 hash of the limit's name and the user ID or address, so the table stores no addresses. The upsert keeps the later of two windows (`GREATEST`), so instances with slightly different clocks can't reset each other's counts.
- **Old rows are pruned** on about one hit in 200, after the response (`after()`), deleting rows whose window began over a day ago. No scheduled job.
- **Fail open.** If the counter can't be reached, the call goes ahead and the failure is logged. The limiter guards quotas; it shouldn't become a second way for the app to break.
- **No address, no address-based limit.** The dev server and the browser tests send no `x-forwarded-for`, so they aren't counted by address. On Vercel the header is always present.

| Limit     | Per window   | Counted by       | Covers                                                                   |
| --------- | ------------ | ---------------- | ------------------------------------------------------------------------ |
| `swipe`   | 90 a minute  | session, else IP | `swipeAction`                                                            |
| `deal`    | 30 a minute  | session, else IP | `moreCardsAction` (runs the recommender)                                 |
| `search`  | 60 a minute  | session, else IP | `searchGamesAction`                                                      |
| `write`   | 60 a minute  | session, else IP | undo, binder changes, starter picks, re-pick, share link                 |
| `guest`   | 20 a 10 min  | IP               | creating a guest (the first swipe or starter-pick save without a cookie) |
| `signin`  | 10 a minute  | IP               | `/api/auth/steam` and its callback (5 sign-ins, each counts twice)       |
| `details` | 120 a minute | IP               | `/api/games/:appid/details` (most answers come from Vercel's cache)      |
| `health`  | 30 a minute  | IP               | `/api/health`                                                            |

Not limited: `importFromSteamAction` (its one-a-minute cooldown already is its limit), `stopSharingAction` (taking something private back must always work) and `signOutAction`.

**What a person sees.** Actions over a limit return `{ slowDown: true, retryAfterSeconds }` instead of throwing:

- a swipe comes back on top with a "Slow down" notice toast, like a swipe that didn't save;
- an undo shows the same toast;
- the deck that can't refill shows a "Dealing too fast" table message with "Deal again";
- starter-pick search and dealing say how long to wait, in place of their "not answering" lines;
- a removed binder card goes back in its slot.

Sign-in over the limit lands on the import screen's "Too many sign-ins at once". The API routes answer 429 with a `Retry-After` header.

## Consequences

- One more query on each limited call. Swipes and deals were already several round trips; the speed test covers the first deal and is re-run in CI.
- The rules live in `src/lib/rate-limit/rules.ts` (pure, unit-tested), the counter in `store.ts`, the Next.js side in `src/app/_lib/rate-limit.ts`. Changing a limit is one number.
- The browser tests fill a counter in the database to its limit and check the message, so no test has to hammer for a minute (`e2e/rate-limit.spec.ts`).
- Page loads themselves (rendering `/`, `/binder`, `/me`) aren't limited. They are the next thing to cover if quotas ever run low, and Vercel's firewall (option B) is the natural place for that outer layer.

## Revisit if

- A real person ever reports the "slow down" message: raise that limit.
- Quotas run low anyway: add Vercel firewall rules in front (B), keeping these for the per-person limits.
- The extra round trip shows in the speed test.
