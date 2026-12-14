# Code tour

> **Status:** complete at launch (Milestone 6). It covers every folder as built in M0–M6.

This page is a map: where things live, the rules behind the layout, and the path one request takes through the code. For _how_ each part was built, read the matching [build-guide chapter](README.md#reading-order).

## The layout, and its three rules

```
src/
├─ app/            Routes (Next.js): pages, Server Actions, API routes
├─ components/     React components, grouped by screen
└─ lib/            Plain TypeScript, one folder per job
scripts/           Command-line tools (the catalog ingest, recommender evaluation, samples)
e2e/               Browser tests (Playwright + axe), and the speed test
media/             The script that makes the README's screenshots and GIF
drizzle/           SQL migrations, generated from src/lib/db/schema.ts
docs/              You are here
```

1. **`lib/` has no React and no Next.js.** Rules, queries and Steam clients are plain functions. They can be unit-tested, and run from a script, without a browser or a server. The Next.js glue (cookies, routes) sits in `src/app/`.
2. **Code the browser runs never imports the database.** Where a feature needs both, the pure part gets its own file: `binder/sorting.ts` next to `binder/binder.ts`, `onboarding/rules.ts` next to `onboarding/starter.ts`, `account/privacy.ts` next to `account/import.ts`.
3. **Unit tests sit next to the file they test** (`deck.ts` → `deck.test.ts`). Browser tests, which cross many files, live in `e2e/`.

## `src/app/`: the routes

| File                                       | What it is                                                                                            |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| `page.tsx`                                 | `/`: the starter picks for a first visit, the deck after that                                         |
| `binder/page.tsx`                          | `/binder`: your want list                                                                             |
| `import/page.tsx`                          | `/import`: after signing in, the Steam import; also sign-in errors                                    |
| `me/page.tsx`                              | `/me`: your Gamer Type player card, or how close you are to one                                       |
| `t/[code]/page.tsx`, `opengraph-image.tsx` | `/t/<code>`: a shared player card, and the PNG its link preview shows                                 |
| `design/page.tsx`                          | `/design`: the live design specimen, every card tier side by side                                     |
| `actions.ts`                               | Every Server Action: swipe, undo, more cards, binder, onboarding, import, sharing your card, sign out |
| `api/auth/steam/route.ts`                  | `GET`: start a Steam sign-in (state cookie, redirect to Steam)                                        |
| `api/auth/steam/callback/route.ts`         | `GET`: finish it: verify, merge the guest, new session                                                |
| `api/auth/steam/_state.ts`                 | The one-time state cookie, and which origins may sign in                                              |
| `api/games/[appid]/details/route.ts`       | `GET`: a card's back (specs, media, latest patch), CDN-cacheable                                      |
| `api/health/route.ts`                      | `GET`: is the database reachable?                                                                     |
| `_lib/session.ts`                          | Reads and writes the session cookie, and replaces it at sign-in. The `_` keeps it out of routing.     |
| `layout.tsx`, `fonts.ts`, `globals.css`    | The HTML shell (with the playmat and footer, and `metadataBase`), typefaces and design tokens         |
| `error.tsx`, `global-error.tsx`            | "Misdeal": a page, or the layout itself, failed to render                                             |
| `not-found.tsx`                            | "Not in this deck": the 404 page                                                                      |

## `src/components/`: what you see

| Folder        | Components                                                                                                                 |
| ------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `card/`       | `GameCard` (the full card), `MiniCard` (binder pockets, the picker)                                                        |
| `deck/`       | `Deck` (the playmat and HUD), `StackCard` (one draggable card), `CardBack`, `Gallery`, `HoloReveal`, `details-cache.ts`    |
| `binder/`     | `Binder`: pages, sleeves, sorting, page turns                                                                              |
| `onboarding/` | `StarterPicks`: the "pick 3 games you love" screen                                                                         |
| `account/`    | `AccountHud` (Valve's button, or your avatar and its menu), `ImportScreen`, `privacy-help.ts` (the steps for each setting) |
| `gamer-type/` | `PlayerCard` (the holo card, with pointer tilt), `ShareControls` (make, copy and take down a link)                         |
| `steam/`      | `useOpenGame`: opens a game in the Steam app or on the website, and shows a notice if a tab was blocked                    |
| `site/`       | `Playmat` (the navy tournament mat under every page), `SiteFooter` (attribution and the Valve disclaimer)                  |
| `states/`     | `TableMessage`: every dead end (error, 404, "No answer", "You've seen them all") in one shape                              |
| (root)        | `MotionPreference`: the ✦ toggle's state                                                                                   |

## `src/lib/`: the logic

| Folder         | Job                                                                                                                                              | Built in |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | -------- |
| `db/`          | The Drizzle schema (every table) and the connection pool                                                                                         | M0–M2    |
| `steam/`       | Steam clients (validated with Zod), `openid.ts` (the login verifier), `player.ts` (profile, library, wishlist) and `open.ts` (app-first opening) | M1–M3    |
| `catalog/`     | The ingest pipeline: extract, transform, load, then TF-IDF scores                                                                                | M1       |
| `cards/`       | What a card shows (`card.ts`: rarity, stars, price) and the queries that load cards                                                              | M2       |
| `deck/`        | Dealing cards (`deck.ts`, which asks the recommender) and saving swipes (`swipes.ts`)                                                            | M2–M4    |
| `recommender/` | Pure: taste vectors, scoring, dealing, reasons, the offline evaluation. `catalog.ts` and `signals.ts` read the database                          | M4       |
| `details/`     | A card's back: specs, media, patch freshness, cached from Steam                                                                                  | M2       |
| `session/`     | Sessions: random tokens, stored as hashes                                                                                                        | M2–M3    |
| `account/`     | Sign-in (`sign-in.ts`), the guest merge (`merge.ts`), the Steam import (`import.ts`), privacy rules (`privacy.ts`)                               | M3       |
| `gamer-type/`  | Pure: features, scored archetypes and modifiers, typed copy. `store.ts` reads the database, stores results and shares them                       | M5       |
| `progression/` | XP, levels and achievements: pure rules plus their storage                                                                                       | M2       |
| `binder/`      | Loading the binder; sorting and paging it                                                                                                        | M2       |
| `onboarding/`  | Starter choices, game search, saving picks                                                                                                       | M2       |
| `sfx/`         | The nine synthesized sounds                                                                                                                      | M2       |
| (root)         | `env.ts` (validated environment variables), `site-url.ts` (our public address), `haptics.ts`, `motion-preference.ts`                             | M0–M6    |

## One swipe, end to end

What happens when you swipe a card right:

```mermaid
sequenceDiagram
  participant U as You
  participant D as Deck.tsx (browser)
  participant A as actions.ts (server)
  participant DB as Postgres

  U->>D: drag past 110 px, or flick
  D->>D: throw the card, play "want", +3 XP on screen
  D->>A: swipeAction({ appid, direction: "want" })
  A->>A: validate with Zod
  A->>DB: no session yet? create the guest + session cookie
  A->>DB: one transaction: the swipe + the want-list row
  A->>DB: add XP, check achievements
  A-->>D: the real XP total and any new achievements
  D->>D: correct the XP bar, show achievement toasts
  Note over D: with 4 cards left, moreCardsAction deals 10 more
  Note over D,A: if the save fails: unswipe puts the card back on top,<br/>takes the XP back and shows "Not saved"
```

The files, in that order:

1. `src/components/deck/StackCard.tsx`: `onDragEnd` decides want, pass or flip.
2. `src/components/deck/Deck.tsx`: removes the card at once (optimistic), calls the action, and tracks the save. If it fails, `unswipe` undoes it on screen.
3. `src/app/actions.ts`: `swipeAction`.
4. `src/app/_lib/session.ts`: `requireUserId`, which creates the guest if there's no session yet.
5. `src/lib/deck/swipes.ts`: `recordSwipe`.
6. `src/lib/progression/store.ts` and `progression.ts`: XP and achievements.

## Where to look when...

| You want to change...                 | Look in                                                    |
| ------------------------------------- | ---------------------------------------------------------- |
| Which games get dealt                 | `src/lib/recommender/` (start at `deal.ts`)                |
| Signal weights (wants, playtime...)   | `DEFAULT_WEIGHTS` in `src/lib/recommender/taste.ts`        |
| How a card looks                      | `src/components/card/` and [design.md](design.md)          |
| Swipe distances, springs              | The constants at the top of `StackCard.tsx`                |
| A sound                               | `src/lib/sfx/sfx.ts`                                       |
| XP, levels, achievements              | `src/lib/progression/progression.ts` (and its tests)       |
| A table                               | `src/lib/db/schema.ts`, then `pnpm db:generate`            |
| Which games are in the catalog        | `src/lib/catalog/normalize.ts`                             |
| What a login must pass                | `verifyLogin` in `src/lib/steam/openid.ts` (and its tests) |
| What happens to guest data at sign-in | `planMerge` in `src/lib/account/merge.ts`                  |
| The advice for a private profile      | `src/components/account/privacy-help.ts`                   |
| An error or empty message             | `src/components/states/TableMessage.tsx` and its callers   |
| The 10-second budget, or throttling   | `e2e/speed.spec.ts`                                        |
| What CI runs                          | `.github/workflows/ci.yml`                                 |
| The README's pictures                 | `media/readme.spec.ts`, then `pnpm readme:media`           |
