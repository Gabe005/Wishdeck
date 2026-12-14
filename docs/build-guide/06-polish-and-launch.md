# 06. Polish and launch

> Milestone 6 · [Roadmap](../roadmap.md#m6-polish--launch) · Decisions: [0036](../decisions/0036-m6-two-prs-neon-branch-ci-throttled-speed-test.md)

## Goal

A stranger gets from the link to swiping in **under 10 seconds on a phone over 4G**, every dead end says what happened and what to do next, and the repo tells the whole story.

Milestone 6 lands as two pull requests ([ADR 0036](../decisions/0036-m6-two-prs-neon-branch-ci-throttled-speed-test.md)). This chapter covers the first, **polish**:

1. **A speed test** that times the goal itself, so the performance work has a before and an after.
2. **The performance pass**, driven by what the test found.
3. **Loading, empty and error states**: the error and 404 pages, and the deck's three silent failures.
4. **The footer**: attribution and the Valve disclaimer on every page.

The second pull request, **launch**, adds:

5. **The browser tests in CI**, each run on its own throwaway Neon branch.
6. **The production address**: `https://wishdeck-app.vercel.app`.
7. **The README**, with screenshots and a demo GIF made by a script.
8. **The final docs**: the architecture refreshed, the code tour finished, a [glossary](../glossary.md) and [lessons learned](../lessons-learned.md).

## Concepts you need

**Throttling.** Chrome can pretend to be a slow phone on a slow network. Playwright reaches that through the Chrome DevTools Protocol: `Network.emulateNetworkConditions` and `Emulation.setCPUThrottlingRate`. We use Lighthouse's mobile profile, "Slow 4G": 150 ms per round trip, 1.6 Mbit/s down, 750 kbit/s up, and a CPU four times slower.

**A waterfall.** The list of every request a page makes, with when it started and finished. Reading one shows where the time goes: waiting for the server, downloading, or the browser working.

**Hydration.** The server sends finished HTML, so the starter picks _appear_ before the page's JavaScript has run. Until React starts in the browser ("hydrates"), tapping a card does nothing. So "ready" means both: the art has loaded _and_ the page is interactive.

**Distance to the database.** The app server talks to Postgres in AWS US East. From Vercel (next door) a round trip takes a few milliseconds; from a PC on another continent it took **235 ms**, and opening a new connection **1.8 s**. The same code is much slower when the server runs far from its database, so a local timing overstates the server's share.

**Error boundaries.** In the App Router, `app/error.tsx` catches anything that fails while a page renders, and shows its own screen instead of a blank one. `app/global-error.tsx` catches failures in the root layout itself, and must bring its own `<html>` and styles. `app/not-found.tsx` answers any address that isn't a page.

## The speed test

`e2e/speed.spec.ts` times two stretches as a stranger, on a throttled emulated Pixel 7, and fails above 10 seconds:

1. **Link → picks:** open `/` until the first row of starter picks is interactive and its art has loaded.
2. **Deal → swipeable:** press "Deal my deck" until the Want button works and the top card's art has loaded.

The visitor's choosing isn't timed. For each stretch it also prints how long our server took to answer (the page request, then the deal request).

It only runs against a production build, because the dev server compiles each page on its first visit:

```powershell
pnpm e2e:speed
```

That builds the app, starts it on port 3100 (`playwright.speed.config.ts`) and runs the test. The same config runs the whole browser suite against a production build: `pnpm exec playwright test --config playwright.speed.config.ts`.

## What the test found, and what changed

Measured from a PC 235 ms from the database, so the server's share is inflated (see above). Before:

| Stretch          | Before     | What the waterfall showed                                                                                                                                                                                          |
| ---------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Link → picks     | 15.4 s     | All 30 starter images (1.3 MB) downloaded at once and shared the 1.6 Mbit/s line, so the first three took ~9 s. Chrome's lazy loading starts 1,250 px ahead on slow connections: every card in the grid qualified. |
| Deal → swipeable | 7.7 s      | 6.5 s of it was the deal request on the server: ~14 database round trips in a row, a new connection or two, and, on a fresh server, the recommender's catalog loading (2.4 s from here).                           |
| **Total**        | **23.1 s** |                                                                                                                                                                                                                    |

The fixes:

1. **Art in two waves** (`StarterPicks.tsx`, `MiniCard.tsx`). The 9 cards a phone shows before scrolling load first, at high priority. The other 21 wait (an empty frame of the same size) until those have loaded, or 4 seconds have passed. The art still comes straight from Steam's CDN ([ADR 0015](../decisions/0015-steam-art-from-steam-cdn.md) stands).
2. **The starter grid is cached** (`app/page.tsx`, `"use cache"` with `cacheLife("hours")`). It's the same for everyone and the catalog changes nightly, so a stranger's first page needs no database query.
3. **The catalog loads while the visitor chooses.** Rendering the starter picks also starts `getCatalog()` in `after()`, so pressing Deal finds it in memory.
4. **The deck's first cards load eagerly at high priority** (`GameCard`'s `eager`, replacing `priority`, which Next.js 16 deprecated).

After (three runs: two on their own, one at the end of the full browser suite):

| Stretch          | Before     | After                                      |
| ---------------- | ---------- | ------------------------------------------ |
| Link → picks     | 15.4 s     | 3.9–5.0 s, of which the server 0.2–2.4 s   |
| Deal → swipeable | 7.7 s      | 5.4–8.4 s, of which the server 4.2–7.7 s   |
| **Total**        | **23.1 s** | **9.2, 9.6 and 13.4 s**: 2 of 3 under 10 s |

From this PC the result straddles the line, and what moves it is the server's share: 6.5 to 8 seconds of waiting on a database 235 ms away, most of it on the deal request (about 14 round trips in a row, plus new connections). The browser's own share is 3 to 6 seconds. Next to the database, on Vercel, the server's share shrinks to a fraction of a second, so the local number is pessimistic. The second pull request runs this test in CI, which also sits near the database, as the fair gate; if it fails there, the deal request's round trips are the next thing to cut (one statement for the guest and its session, one for the picks).

### Database indexes: measured, nothing to add

`EXPLAIN ANALYZE` on Neon for the hot queries:

| Query                                     | Plan                            | Time    |
| ----------------------------------------- | ------------------------------- | ------- |
| Starter grid (top 30 by popularity)       | index scan on `popularity_rank` | 0.07 ms |
| A card's top 3 tags                       | primary-key index scan          | 0.06 ms |
| Name search ("hollow knight")             | sequential scan, 7,939 rows     | 3.0 ms  |
| Catalog count (on every card query)       | sequential scan                 | 2.3 ms  |
| The recommender's catalog (once a server) | parallel sequential scans       | 109 ms  |

Every per-user table already has a primary key starting with `user_id`, which serves "everything of this user's". The only sequential scans are over 8,000 rows and take milliseconds; a trigram index for search would pay off somewhere past 100,000 games. So none were added. The time is in the round trips, not the queries.

## Loading, empty and error states

What already existed: a private profile names the exact setting to change ([ADR 0028](../decisions/0028-private-profiles-name-the-exact-setting.md)); Steam being down has its own message on the import screen and the card backs; the empty binder says "No cards yet"; every page streams behind a short "Shuffling the deck…" line.

What was missing, and now isn't:

| Situation                                       | Before                                      | Now                                                                                                         |
| ----------------------------------------------- | ------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| A page fails to render (database down)          | Next.js's bare default error page           | **Misdeal** (`app/error.tsx`): it wasn't you, your swipes are kept, "Try again", an error code for the logs |
| The root layout fails                           | the same                                    | `app/global-error.tsx`, with its own document                                                               |
| An address that isn't a page                    | Next.js's default 404                       | **Not in this deck** (`app/not-found.tsx`), status 404                                                      |
| The deck asks for more cards and gets no answer | "Shuffling more games…" forever             | **No answer**, with "Deal again". While cards remain, each swipe quietly retries                            |
| Every game has been swiped, owned or wishlisted | "Shuffling more games…" forever             | **You've seen them all**, with a link to the binder                                                         |
| A swipe never reaches the server                | The card was gone, the choice silently lost | The card comes back on top with its XP taken back, and a "Not saved" notice says why                        |
| An undo never reaches the server                | Silently lost                               | An "Undo not saved" notice                                                                                  |
| Search or "Deal my deck" fails on the picks     | "Searching…" forever; an unhandled error    | "Search isn't answering"; the button reads "Didn't go through. Deal again", picks kept                      |

They share one component, `TableMessage` (`src/components/states/`), drawn like the binder's empty page: a mono kicker, a big condensed title, two short sentences, one main action. Every dead end looks like part of the same table.

## The footer

`SiteFooter` sits under every page (`app/layout.tsx`): Wishdeck isn't affiliated with or endorsed by Valve, Steam's trademarks are Valve's, the game data and art come from Steam (linked), and a link to the source. Its text is 6.0:1 against the table, above the 4.5:1 small text needs. On the starter picks, whose tray is fixed to the bottom of the screen, it leaves room under the tray.

## The playmat

The first look at the polished app was "a bit bare": the mat was near-black with a texture too faint to see, and on a wide screen everything beside the content column was empty. [ADR 0037](../decisions/0037-navy-tournament-playmat.md) turned it into a navy tournament mat. `Playmat` (`src/components/site/`) is drawn once in the root layout, fixed to the viewport, so every page scrolls over the same table:

- **Felt:** navy, with fine fiber noise, three broad dye patches so it isn't one flat color, the lamp from above and a dark vignette. All CSS gradients plus one small SVG noise tile.
- **Printing:** a double border, ruler ticks, mirrored corner brackets and a seal in the middle, in a brass ink at 7–24%. Inline SVG, so the seal's lettering uses the app's own mono face.
- **Props:** two card backs, a die and two counters at the edges, only from 1100px wide, where the sides are empty.

Two things to know when changing it. It's `position: fixed` with `z-index: 0`, placed before the page in the DOM, so the page (positioned, later) paints above it; the footer needed `position: relative` to do the same, because unpositioned blocks paint _under_ positioned ones. And pages must stay transparent: a background on `.page` would hide the whole mat.

Making the pages transparent had a side effect worth knowing: axe started failing the deck's zone labels ("Deck", "Play zone", "Binder") at 3.8:1. They were just as faint before, but axe can't measure text over a background _image_, so it had marked them "needs review" and moved on. Over a plain body color it could measure them. They're now chalk at 66% (6.6:1).

## The browser tests in CI

Until now the browser tests ran only when someone remembered `pnpm e2e`. CI now has a second job, `e2e` in [`.github/workflows/ci.yml`](../../.github/workflows/ci.yml), next to the lint-typecheck-test-build job:

1. Install Chromium (both test projects, Pixel 7 and Desktop Chrome, run in it).
2. **Create a Neon branch** named `ci/run-<run id>-<attempt>` with `neondatabase/create-branch-action`. A branch is a copy-on-write copy of production: the real 8,000-game catalog, ready in seconds, and nothing the tests write reaches production.
3. `pnpm db:migrate` against it, so a pull request that adds a migration is tested with it.
4. `E2E_PRODUCTION=1 pnpm e2e`: build, start on port 3100, run every browser test, the speed test included. GitHub's runners and the database are both in the US East, so the server's share of the speed test is close to what Vercel sees: this is the fair 10-second gate.
5. On failure, upload `test-results/` (Playwright traces) as a build artifact.
6. **Delete the branch**, whatever happened. If that step never runs (a cancelled run), the branch was created with an expiry two hours out and Neon deletes it anyway.

The job needs two settings on GitHub, which only the repo owner can add (**Settings → Secrets and variables → Actions**):

| Name              | Kind     | Where it comes from                                                                |
| ----------------- | -------- | ---------------------------------------------------------------------------------- |
| `NEON_API_KEY`    | Secret   | Neon console → account or organization settings → API keys → create one            |
| `NEON_PROJECT_ID` | Variable | Neon console → the project → Settings → General → Project ID (e.g. `wild-sun-123`) |

Without `NEON_PROJECT_ID` the job is **skipped**, not failed (`if: vars.NEON_PROJECT_ID != ''`), so a fork or a fresh clone still gets a green check from the first job. It's a variable rather than a secret on purpose: a job-level `if` can read variables but not secrets, and a project id isn't secret.

Before the first CI run, the same command ran locally (`E2E_PRODUCTION=1 pnpm e2e`): 36 tests passed on both projects, and the speed test failed as it does from this PC, at 12.2 s (5.2 s to the picks, 7.0 s from "Deal" to a swipeable card, 6.2 s of it the server).

The first CI run ([#10](https://github.com/Gabe005/Wishdeck/pull/10)) passed: 37 tests in 2.9 minutes, and the speed test at **9.2 s** (5.1 s to the picks, 4.1 s from "Deal" to a swipeable card). Next to the database, the deal request's server share fell from 6.2 s to 1.5 s, which is the whole difference. The margin is 0.8 s, so the deal request's round trips stay the first thing to cut if it ever creeps over.

## The production address

Vercel gave the project `wishdeck-eight.vercel.app` when it was first deployed, because `wishdeck.vercel.app` belongs to someone else's app. The `-eight` reads as auto-generated, which it is, so Wishdeck claims a free name of its own ([ADR 0036](../decisions/0036-m6-two-prs-neon-branch-ci-throttled-speed-test.md), option 4A): **`https://wishdeck-app.vercel.app`**.

Three settings on Vercel, all by hand (Project → Settings):

1. **Domains → Add** `wishdeck-app.vercel.app`, connected to production.
2. **Domains:** edit `wishdeck-eight.vercel.app` to **redirect** (308) to the new name, so old links keep working and every visitor ends up at the one address Steam sign-in trusts.
3. **Environment Variables:** `APP_ORIGIN` = `https://wishdeck-app.vercel.app`, for Production, then redeploy.

In the code, the address now has one more reader. A shared Gamer Type (`/t/<code>`) has a preview image, and chat apps need its full address, so the root layout sets `metadataBase` from `siteUrl()` (`src/lib/site-url.ts`): `APP_ORIGIN` first, then the production host Vercel sets itself. Before, a production build warned that it fell back to `http://localhost:3000`. `siteUrl` deliberately doesn't use `getServerEnv()`, because the layout is read at build time and the CI build has no `DATABASE_URL` to validate.

## The README's pictures

The README shows the app instead of describing it: a demo GIF and six stills. They're made by a script, `pnpm readme:media` (`media/readme.spec.ts`, through `playwright.media.config.ts`), so they can be re-made in a few minutes after any UI change, instead of going stale:

- It's a Playwright test file, but in its own folder (`media/`), so `pnpm e2e` and CI never run it. It drives a Pixel 7-sized browser on a local production build.
- **The stranger's first minute:** pick three games (the third from search), deal, flip a card, swipe, open the binder. Playwright records it as a video; `ffmpeg` (which must be installed) cuts the page loading off the start and turns it into a looping GIF at 8 frames a second, 260 px wide, with a palette made for the clip. About 4 MB for 27 seconds.
- **The player card:** a fake Steam user (the same trick as the browser tests, [ADR 0031](../decisions/0031-testing-sign-in-seeded-sessions.md)) with a library of real catalog games, mostly turn-based strategy. Then Share, and the link's preview image is saved too.
- Stills wait until every image _on screen_ has loaded. Off-screen lazy images (the gallery on a card's back) never load, so waiting for all of them hangs.
- The card's back is taken before the first Want: the "First pick" achievement toast would cover it.
- Everything it creates in the database is deleted at the end.

## Code walkthrough

1. **`e2e/speed.spec.ts`.** The throttling, the two stretches, the server's share from `request.timing()`.
2. **`playwright.config.ts`**, **`playwright.speed.config.ts`.** `makeConfig({ production })`: which server the tests drive. A production server gets `APP_ORIGIN` set to its own address, because a production build only accepts Steam logins there ([ADR 0026](../decisions/0026-steam-openid-hand-rolled-verifier.md)).
3. **`src/components/onboarding/StarterPicks.tsx`.** `FIRST_WAVE`, `artFor`, `data-interactive`, and the search and deal failures.
4. **`src/app/page.tsx`.** `starterChoices` (cached) and `warmCatalog`.
5. **`src/components/deck/Deck.tsx`.** `Supply` (`ok`, `failed`, `exhausted`), `unswipe`, and `pushToast` with its two kinds.
6. **`src/app/error.tsx`**, **`global-error.tsx`**, **`not-found.tsx`**, **`src/components/states/TableMessage.tsx`**, **`src/components/site/SiteFooter.tsx`.**
7. **`src/components/site/Playmat.tsx`** and **`playmat.module.css`.** The felt layers, the mirrored corners, the seal's `textPath`, the props.
8. **`.github/workflows/ci.yml`**, job `e2e`. The branch's name and expiry, the two connection strings (`db_url_pooled` for the app, `db_url` for migrations), and the delete step's `if: always()`.
9. **`src/lib/site-url.ts`** and `metadataBase` in **`src/app/layout.tsx`.**
10. **`media/readme.spec.ts`.** `artLoaded` (on-screen only), `swipe` (a mouse drag), and the ffmpeg filter that makes the GIF.

## Verify it works

```powershell
pnpm test           # 230 unit tests
pnpm e2e:speed      # builds, starts on port 3100, times a stranger (the 10 s gate is fair near the database)
pnpm exec playwright test --config playwright.speed.config.ts   # every browser test, on a production build
```

`e2e/states.spec.ts` covers the failures by aborting Server Action requests in the browser (they're POSTs with a `Next-Action` header): a swipe that never saves comes back on top; a deck whose refills fail says "No answer" and deals again once the network returns; an unknown address gets the 404 page. "You've seen them all" has no browser test (emptying an 8,000-game catalog isn't practical); it's the same branch with a different message.

By hand: open `/no-such-page`; and with the dev server stopped mid-deck, swipe until the cards run out.

## What can go wrong

| Symptom                                                         | Cause                                                                                                               | Fix                                                                       |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| The speed test's three taps did nothing, then it timed out      | The cards were drawn and their art loaded, but the page's JavaScript hadn't started: taps before hydration are lost | The picker sets `data-interactive` once React runs; the test waits for it |
| A contrast failure on a card's price, only sometimes            | axe scanned the top card while it was still fading in from the deal; a production build made the race likelier      | `settled()` in `e2e/axe.ts` waits until the card stops moving and fading  |
| The sign-in route tests got 400 against a production build      | Production refuses logins at any origin but `APP_ORIGIN`, and the test server had none                              | `makeConfig` sets `APP_ORIGIN` for the server it starts                   |
| "Unstable value `Date.now()` while prerendering" on `/t/[code]` | The shared card's metadata queried the database before declaring itself per-request                                 | `await connection()` first in `generateMetadata`                          |
| A failed swipe insert in the test server's log                  | A test ended right after "Want" and deleted its guest while the swipe was still saving                              | The test waits for the network to go quiet first                          |
| `pnpm e2e:speed` with `E2E_BASE_URL=` (empty) crashed           | `??` keeps an empty string                                                                                          | `\|\|` in the config, which treats it as unset                            |

## Interview talking points

- "I wrote the test for the goal before touching performance. It failed at 23 seconds, which was more useful than any guess: the cause was 30 images sharing a slow line, not the code I'd have suspected."
- "The fix kept the earlier decision to serve art straight from Steam's CDN. Instead of resizing images, I changed the order: the nine you can see first, the rest after."
- "The test reports the server's share separately, because from my PC every database round trip is 235 ms and on Vercel it's a few. Without that split, I'd have 'optimized' away a cost real users never pay."
- "I checked the indexes with `EXPLAIN ANALYZE` and added none. The slowest per-request query is 3 ms over 8,000 rows. Saying 'measured, nothing to fix' is a result too."
- "A failed swipe puts the card back on top. An optimistic UI has to undo itself honestly when the server says no; otherwise the binder silently disagrees with what the user saw."
- "When the background looked bare, I wrote down four directions with their trade-offs first. A wall of game art was the obvious 'gamer' look, but my own design rules had already rejected it for contrast; a printed play mat got the same feeling from the card language the app already had, for 2 KB and no downloads."
- "Ready means interactive, not painted. The speed test caught taps being lost before hydration, so it waits for React, not just for pixels."
