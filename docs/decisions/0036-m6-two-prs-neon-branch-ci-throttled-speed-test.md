# 0036. Milestone 6: two pull requests, a Neon branch per CI run, a throttled speed test, a free vercel.app address

- **Status:** Accepted
- **Date:** 2026-12-13
- **Refines:** [0024](0024-browser-tests-playwright-axe.md) (browser tests move into CI), [0008](0008-hosting-vercel-neon.md) (the production address)

## Context

Milestone 6 is "polish and launch": loading, empty and error states; a performance pass; the browser tests running in CI; an attribution footer; a README with screenshots; and the production deploy. Its goal is that a stranger gets from the link to swiping in under 10 seconds on a phone over 4G. Four choices needed making before any code.

## Options considered

### 1. How to split the work

**A. Two pull requests (chosen).** First the polish (states, performance, indexes, footer, the speed test), then the launch (tests in CI, README, deploy, final docs).

- Pros: the same rhythm as Milestone 5; each diff is small enough to review and explain; the launch screenshots show the polished app.
- Cons: two review rounds.

**B. One pull request.** Cons: a very large diff, hard to read and to explain.

**C. Three pull requests** (states, performance, launch). Cons: more overhead; the performance work is small on its own.

### 2. Which database the browser tests use in CI

The tests write to the database (guests, fake Steam users), so CI needs one it can write to.

**A. A new Neon branch for every run (chosen).** Neon's official GitHub action makes a copy-on-write branch of the database, and the run deletes it at the end.

- Pros: the real catalog, fully isolated runs, nothing left behind; what the roadmap planned.
- Cons: a `NEON_API_KEY` secret and a project-id variable on GitHub; about a minute more per run.

**B. One long-lived `ci` branch, reset before each run.** Cons: two overlapping runs collide; a crashed run's leftovers wait for the next reset.

**C. Keep the browser tests local.** Cons: drops a roadmap item; regressions show up only when someone remembers to run them.

### 3. How to prove "under 10 seconds on a phone over 4G"

**A. A throttled browser test (chosen).** Playwright slows the network to 4G speeds and the CPU to a mid-range phone's, opens the link as a stranger, and times until the first card can be swiped. Above 10 seconds, the test fails.

- Pros: measures the exact goal (swipeable, not just "loaded"); runs wherever the other browser tests run; no new tools.
- Cons: an emulation, not a real phone, so one real-phone check stays on the list.

**B. A Lighthouse report.** Cons: measures page load rather than "swipeable", and a snapshot in the docs goes stale.

**C. Both.** Cons: more to keep current for little extra proof.

### 4. The production address

`wishdeck.vercel.app` belongs to someone else's app, so the docs' example address was never ours.

**A. A free `*.vercel.app` name (chosen).** Pros: free, no DNS. Cons: a less polished link.

**B. A custom domain.** Cons: costs money every year, and DNS setup.

**C. Decide later.** Cons: the README and screenshots wait on it.

## Decision

1A, 2A, 3A, 4A. The speed test ships in the first pull request, so the performance pass is measured before and after; it joins CI with the rest of the browser tests in the second.

## Consequences

- The speed test is a browser test like the others: it needs the dev server or, for a fair number, a production build (`E2E_BASE_URL`). The dev server compiles on first visit, so the 10-second gate is checked against a production build.
- CI gains a second job that needs two GitHub settings the owner adds by hand.
- Every mention of `wishdeck.vercel.app` in the docs changes to the real address in the second pull request.

## Revisit if

- The emulated time and a real phone disagree by more than a couple of seconds: tune the throttling profile to match.
- Neon's free plan limits branches per project below what CI needs: switch to 2B.
