# Roadmap

We build Wishdeck in milestones, and each one ends at a checkpoint: something you can run, a docs chapter explaining it, and a review before the next one starts ([ADR 0010](decisions/0010-process-milestones-with-checkpoints.md)).

```mermaid
flowchart LR
  M0[M0 Setup] --> M1[M1 Steam catalog] --> M2[M2 Swipe deck] --> M3[M3 Steam sign-in] --> M4[M4 Recommender] --> M5[M5 Gamer Type] --> M6[M6 Polish + launch]
```

The order is deliberate: **data first, then the experience, then the intelligence.** Until real cards exist, nothing can be swiped. The recommender comes after sign-in because it needs real libraries to learn from and to be measured against.

---

## Before we start: your to-dos

These need your accounts, so they're yours to do. Put secrets into files yourself, never paste them into chat.

1. **Node.js LTS + pnpm.** Milestone 0 checks what's already installed and walks you through anything missing.
2. **A GitHub account** and an empty repo named `wishdeck`.
3. **A Steam Web API key** from <https://steamcommunity.com/dev/apikey>. The "domain" field can be `localhost` for now. Your Steam account must have spent at least $5 on Steam; "limited" accounts can't get a key. In Milestone 0 you'll paste the key into `.env.local`, which is never committed.
4. **A Neon account** (Postgres) and **a Vercel account** connected to GitHub. Both are free tiers, set up during Milestone 0.
5. In your Steam privacy settings, set **"Game details" to public**, so we can test the import in Milestone 3.

---

## M0: Project setup

**Goal:** an app that does almost nothing yet but is real and deployed, with the tooling every later milestone depends on.

- Git repo pushed to GitHub; Next.js + TypeScript (strict) scaffold; pnpm.
- ESLint + Prettier; Vitest wired up with a first test.
- GitHub Actions CI: lint, typecheck and test on every push.
- `.env.example` documenting every environment variable, and how secrets reach the server but never the browser.
- Neon database connected through Drizzle, with a `/api/health` route that queries it.
- First deploy to Vercel.

**Done when:** a push to `main` deploys a page reporting that the database is reachable, and CI is green.
**Docs:** `build-guide/00-setup.md`, covering each tool and why it was chosen, the commands, and how env vars flow.

## M1: Steam data + catalog

**Goal:** a Postgres catalog of about 10–20k games holding everything a card needs ([ADR 0005](decisions/0005-catalog-prebuilt-ingestion.md), [ADR 0014](decisions/0014-catalog-from-steam-getitems.md)).

- ~~**Spike:** test whether `IStoreBrowseService/GetItems` can batch tags and reviews.~~ Done 2026-11-30: it can, 250 games per call. Steam's app list + `GetItems` replace SteamSpy and the per-game calls ([ADR 0014](decisions/0014-catalog-from-steam-getitems.md)).
- Typed Steam clients in `src/lib/steam/` for `GetAppList`, `GetItems` and `GetTagList`. Each response is checked with Zod (saved real responses are the test fixtures), and calls go out politely, with backoff on errors.
- DB schema for `games`, `tags`, `game_tags`.
- Ingestion script: app list → `GetItems` in batches of 200 → filter → upsert. It can be resumed, and running it twice changes nothing extra.
- Nightly GitHub Actions workflow: changed apps, plus one batched price and review refresh.
- Precompute tag IDF weights and game vectors for the recommender.
- Filter out adult-only content by default.

**Done when:** at least 5,000 games are in the DB, each with a banner, price, review summary and at least 5 tags. A run can be killed partway and resumed. Re-running changes nothing unless Steam's data changed.
**Docs:** `build-guide/01-steam-catalog.md`; every endpoint in `steam-api.md` marked _Verified_ with a real sample response; the data model diagram updated.

**Status (2026-11-30): built and merged** ([#2](https://github.com/Gabe005/Wishdeck/pull/2)). All checks pass on 8,193 games. The resume test (a hard kill mid-scan) and the idempotency test both passed. Results are in [build guide 01](build-guide/01-steam-catalog.md#verify-it-works).

## M2: The swipe deck (guest mode)

**Goal:** the core experience working end to end, with no accounts yet.

- Design tokens, typefaces, and the collectible card component in every rarity tier ([ADR 0009](decisions/0009-visual-direction-collectible-card.md)).
- The deck: drag-to-swipe physics, WANT/PASS stamps, buttons, keyboard controls (← pass, → want, Enter opens the game on Steam, Z undoes), and undo.
- Tapping a card opens it on Steam: a `steam://` link with a fallback to the store website. ~~Plus a user setting to choose.~~ No setting: the app is tried first and the website opens if it doesn't answer ([ADR 0022](decisions/0022-open-games-steam-app-first.md)).
- Anonymous guest sessions; onboarding where you pick ~~a few tags or~~ 3 favorite games so the first deck isn't random ([ADR 0023](decisions/0023-onboarding-three-games-you-love.md)).
- The want list shown as a binder page, plus the "Send to Steam" handoff ([ADR 0003](decisions/0003-wishlist-in-app-with-steam-handoff.md)): a 9-pocket binder with a "Wishlist ↗" button on each card ([ADR 0021](decisions/0021-binder-and-per-card-steam-handoff.md)).
- The next cards and their images load in advance, so the deck never waits.
- Temporary deck order: popular, well-reviewed games with a simple tag match against your onboarding picks. M4 replaces this.

**Done when:** 50 swipes in a row feel smooth on a mid-range phone; the deck works by touch, mouse and keyboard, and with reduced motion on; an automated accessibility check finds no critical problems.
**Docs:** `build-guide/02-swipe-deck.md`, `design.md` (the design system), and the start of the code tour.

**Status (2026-12-03): built and merged** ([#3](https://github.com/Gabe005/Wishdeck/pull/3)). Added along the way: a flippable card back with specs and media, a playmat with card physics and sound, and collector progression ([ADRs 0016–0020](decisions/README.md)). Browser tests (Playwright + axe) moved here from M6 to check accessibility: 12 of 12 runs pass ([ADR 0024](decisions/0024-browser-tests-playwright-axe.md)). Left for you: the 50-swipe feel check on a real phone ([build guide 02](build-guide/02-swipe-deck.md#your-step-50-swipes-on-your-phone)).

## M3: Sign in through Steam + import

**Goal:** signing in makes the deck noticeably more yours ([ADR 0004](decisions/0004-accounts-guest-first-steam-optional.md)).

- Steam login with OpenID 2.0, where every login is verified with Steam; secure session cookies.
- Import of the profile, the library with playtime, and the Steam wishlist; re-import on demand and automatically when the data is older than 24 hours.
- Private profiles detected, with clear steps to fix them rather than an error.
- Guest swipes and the want list merged into the account at sign-in.
- Games you sent to Steam get an "On Steam" mark once the next import finds them in your Steam wishlist.

**Done when:** signing in with a public profile changes what the deck shows; a private profile gets a helpful message; guest swipes survive sign-in.
**Docs:** `build-guide/03-steam-sign-in.md`, with the sign-in sequence diagram and a security checklist.

**Status (2026-12-03): built and merged** ([#4](https://github.com/Gabe005/Wishdeck/pull/4)). Sign-in is verified with Steam on every login, with a one-time state against login CSRF ([ADR 0026](decisions/0026-steam-openid-hand-rolled-verifier.md)). The import runs on its own screen after sign-in ([0027](decisions/0027-steam-import-screen-and-refresh.md)); private profiles get the exact setting to change ([0028](decisions/0028-private-profiles-name-the-exact-setting.md)); a guest merges into an existing account with the newest swipe winning ([0025](decisions/0025-guest-merge-newest-swipe-wins.md)). The deck stops dealing owned games and seeds from playtime ([0029](decisions/0029-m3-deck-exclude-owned-seed-from-playtime.md)). 135 unit tests and 24 of 24 browser runs pass. Left for you: one real sign-in with your own account, and `APP_ORIGIN` on Vercel ([build guide 03](build-guide/03-steam-sign-in.md#your-step-one-real-sign-in)).

## M4: The recommender

**Goal:** decks that clearly beat "just show popular games" ([ADR 0006](decisions/0006-recommender-tag-vectors.md)).

- A taste vector built from the library (weighted by playtime), the Steam wishlist, swipes and onboarding picks.
- Scoring = taste similarity × review quality × a popularity prior ([ADR 0033](decisions/0033-popularity-prior-and-hidden-gem-slot.md)). Games you own, already swiped or already want are excluded.
- Decks of 10 that include ~~1–2~~ 2 "wildcards" so the deck can discover new tastes, plus 1 hidden gem ([ADR 0033](decisions/0033-popularity-prior-and-hidden-gem-slot.md)).
- A "Because you like Roguelike + Co-op" chip on each card.
- Unit tests built on sample ("fixture") users, plus an **offline evaluation script**: hide part of a real wishlist and measure how much of it the recommender finds again.

**Done when:** the evaluation beats the popular-games baseline by a clear margin (both numbers recorded in the docs), and the reason chip makes sense on 10 random cards.
**Docs:** `build-guide/04-recommender.md`, with the math in plain words, a worked example with real numbers, and the evaluation results.

**Status (2026-12-12): built and merged** ([#5](https://github.com/Gabe005/Wishdeck/pull/5)). The recommender runs in the server's memory ([ADR 0032](decisions/0032-m4-recommender-in-typescript-weighted-sampling.md)). Taste alone lost to the popular-games baseline, so the score gained a popularity prior, and each hand a hidden-gem card to keep rare pulls ([0033](decisions/0033-popularity-prior-and-hidden-gem-slot.md)). On a real played library, hit rate@50 is **23.8% against 17.1%** for popular games; on the 14-game Steam wishlist the two tie at 14.3%, too few games to tell apart ([build guide 04](build-guide/04-recommender.md#evaluation)). Each hand is 7 matches, 1 hidden gem and 2 wildcards, and every card prints its reason. Left for you: read the 10-card sample in the guide (or run `pnpm deck:sample`) and judge the reasons; more profiles would make the numbers sturdier.

## M5: Gamer Type

**Goal:** a player card that's personal, funny and shareable ([ADR 0007](decisions/0007-gamer-type-handwritten-archetypes.md), [ADR 0034](decisions/0034-m5-gamer-type-scored-rules-stored-results.md)).

- Feature extraction: the tags you spend the most hours in, total hours, the share of your library you've never played, the solo vs. multiplayer split, and more.
- About 15 archetypes plus modifiers, with hand-written copy that fills in your real stats.
- A rules engine with priorities, tested with sample profiles.
- The holo player-card page; a provisional type for guests after 30 swipes.
- A share image for link previews (Open Graph) and a share link.

**Done when:** each sample profile lands on its expected type in tests, and your own result makes you laugh at least once.
**Docs:** `build-guide/05-gamer-type.md`.

**Status (2026-12-13): built and merged** ([#6](https://github.com/Gabe005/Wishdeck/pull/6), [#7](https://github.com/Gabe005/Wishdeck/pull/7)). Two pull requests: the engine (14 scored archetypes, The Tourist, 6 modifiers, typed copy; [ADR 0034](decisions/0034-m5-gamer-type-scored-rules-stored-results.md)), then the card. The type is stored at each Steam import; the holo player card lives at `/me`, reached by tapping your level; guests get a provisional card after 30 swipes, worked out each time they open it ([0035](decisions/0035-player-card-page-and-provisional-on-view.md)). Share links are random, `noindex` and can be taken down, with a link preview drawn from your stats. Every sample profile lands on its type; 230 unit tests pass, and the browser tests cover the empty, provisional, shared and taken-down states. On a real account: The Squad Leader, Hard to Please, with The Frame-Data Fiend three points behind ([build guide 05](build-guide/05-gamer-type.md#a-worked-example-with-real-numbers)). Left for you: the laugh test on your own card.

## M6: Polish + launch

**Goal:** a stranger can go from the link to swiping in under 10 seconds, and the repo tells the whole story.

- Loading, empty and error states everywhere: Steam is down, the profile is private, the deck is used up.
- Performance pass: image sizes, caching, DB indexes.
- Playwright end-to-end tests for the main flows: started in M2 ([ADR 0024](decisions/0024-browser-tests-playwright-axe.md)); here they run in CI against a throwaway Neon branch.
- Attribution and disclaimer footer.
- README with screenshots and a demo GIF; production deploy, optionally on a custom domain.

**Done when:** the "under 10 seconds" goal holds on a phone over 4G, and every docs page is current.
**Docs:** a final architecture refresh, the code tour, a glossary, and a **lessons learned** page (interview gold).

**Status (2026-12-14): built and merged** ([#8](https://github.com/Gabe005/Wishdeck/pull/8), [#9](https://github.com/Gabe005/Wishdeck/pull/9), [#10](https://github.com/Gabe005/Wishdeck/pull/10), [#12](https://github.com/Gabe005/Wishdeck/pull/12); [ADR 0036](decisions/0036-m6-two-prs-neon-branch-ci-throttled-speed-test.md)). The goal holds: the speed test passes in CI at **9.2 s** on an emulated phone over Slow 4G, down from **23.1 s** when the test was first written. In: error and empty states, the speed work, the footer and playmat, every browser test in CI on a throwaway Neon branch, the production address [wishdeck-app.vercel.app](https://wishdeck-app.vercel.app), a README with screenshots and a demo GIF, and the final docs ([glossary](glossary.md), [lessons learned](lessons-learned.md)). Rate limiting, planned for this milestone, followed right after launch ([ADR 0038](decisions/0038-rate-limits-postgres-fixed-window.md)): every Server Action and API route counts calls per person in Postgres and answers "slow down" over the limit. Details in [build guide 06](build-guide/06-polish-and-launch.md).

---

## Stretch ideas (not committed)

- **Sale alerts** when a game on your want list is discounted.
- **Booster-pack mode:** open 10 cards at once with a rarity reveal.
- **Embeddings** to capture a game's "feel" beyond its tags (would partly supersede ADR 0006).
- **A companion browser extension** for true one-swipe Steam wishlisting (see the trade-offs in ADR 0003).
- **A docs website** built from these same Markdown files (Astro Starlight).
