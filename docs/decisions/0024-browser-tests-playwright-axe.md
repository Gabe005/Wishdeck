# 0024. Browser tests: Playwright with axe, run locally against the dev server

- **Status:** Accepted
- **Date:** 2026-12-03
- **Moves part of Milestone 6 earlier:** the roadmap had Playwright in M6; M2's "done when" needs an automated accessibility check now

## Context

Milestone 2 is done when "the deck works by touch, mouse and keyboard, and with reduced motion on; an automated accessibility check finds no critical problems". Unit tests (Vitest) cover the pure logic: rarity, XP, sorting, the opener's device rule. They can't see a rendered page, though: colors, focus, what a screen reader is told, or whether a swipe actually reaches the binder.

## Options considered

**A. Playwright plus axe (`@axe-core/playwright`) (chosen)**

- ✅ A real browser: real layout, colors, focus and motion.
- ✅ Drives the flows like a person would: click, type, keyboard.
- ✅ axe is the industry-standard rule engine, checking WCAG rules.
- ❌ Slower (about 1.5 minutes for the suite).
- ❌ Needs a running app and a database.

**B. Vitest + jsdom + axe**

- ✅ Fast, no browser.
- ❌ jsdom has no layout, so it can't check contrast or anything visual.
- ❌ Can't run the real deck with its animations.

**C. Lighthouse CI**

- ✅ One accessibility score per page.
- ❌ No flows: it can't open the card back or check the binder after a swipe.

## Decision

Option A, run with `pnpm e2e` (`playwright.config.ts`, tests in `e2e/`).

- **Two devices:** a phone (Pixel 7) and desktop Chrome. Every test runs on both.
- **Accessibility scans** (`e2e/axe.ts`): the starter picks, the empty binder, a binder with a card, the `/design` specimen, the deck and the card back. They check WCAG 2.2 A and AA rules. A **critical or serious** finding fails the test.
- **Flows** (`e2e/deck.spec.ts`):
  - Pick 3 games (one through search), want the top card, find it in the binder.
  - With **reduced motion** on, the keyboard alone can pass, undo and want.
- **Isolation:**
  - Tests use `http://127.0.0.1:3000`, whose cookies are separate from `localhost`'s, so a test never touches the guest you use yourself.
  - `allowedDevOrigins` in `next.config.ts` lets the dev server's scripts load on that address.
  - Each test deletes the guest it created (`e2e/guests.ts`), so runs leave nothing in the database.
- **Not in CI yet.** The tests need a database. Pointing CI at the real one would make every pull request write to it. Milestone 6 gives CI its own throwaway Neon branch per run.

## Consequences

The first run found real problems, all now fixed:

| Found                                                                                                              | Fix                                                            |
| ------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------- |
| Small red text and pills: 4.2:1 contrast (AA needs 4.5:1)                                                          | A deeper accent, `--color-accent-deep` (5.9:1), for small text |
| The stars' `aria-label` on a plain element (not allowed)                                                           | `role="img"` on the star group                                 |
| Cards under the top card hidden from screen readers but still reachable with Tab                                   | `inert` instead of `aria-hidden`                               |
| Buttons whose spoken name didn't contain their visible text                                                        | Names come from the visible text                               |
| **A race:** a game wanted just before tapping Binder could be missing (the binder rendered before the save landed) | The Binder link waits for pending saves                        |

One false alarm taught a rule: a scan taken mid-animation reads half-transparent text as low contrast. Tests now wait for the card back to finish flipping before scanning.

## Revisit if

- CI gets a database branch per run (Milestone 6): run `pnpm e2e` on every pull request.
- The suite gets slow: run accessibility scans on one device only.
