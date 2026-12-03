# Code tour

> **Status:** started in Milestone 2, covering what's built so far (M0–M2). Each milestone adds its part; Milestone 6 finishes it.

This page is a map: where things live, the rules behind the layout, and the path one request takes through the code. For _how_ each part was built, read the matching [build-guide chapter](README.md#reading-order).

## The layout, and its three rules

```
src/
├─ app/            Routes (Next.js): pages, Server Actions, API routes
├─ components/     React components, grouped by screen
└─ lib/            Plain TypeScript, one folder per job
scripts/           Command-line tools (the catalog ingest)
e2e/               Browser tests (Playwright + axe)
drizzle/           SQL migrations, generated from src/lib/db/schema.ts
docs/              You are here
```

1. **`lib/` has no React and no Next.js.** Rules, queries and Steam clients are plain functions. They can be unit-tested, and run from a script, without a browser or a server. The Next.js glue (cookies, routes) sits in `src/app/`.
2. **Code the browser runs never imports the database.** Where a feature needs both, the pure part gets its own file: `binder/sorting.ts` next to `binder/binder.ts`, `onboarding/rules.ts` next to `onboarding/starter.ts`.
3. **Unit tests sit next to the file they test** (`deck.ts` → `deck.test.ts`). Browser tests, which cross many files, live in `e2e/`.

## `src/app/`: the routes

| File                                    | What it is                                                            |
| --------------------------------------- | --------------------------------------------------------------------- |
| `page.tsx`                              | `/`: the starter picks for a first visit, the deck after that         |
| `binder/page.tsx`                       | `/binder`: your want list                                             |
| `design/page.tsx`                       | `/design`: the live design specimen, every card tier side by side     |
| `actions.ts`                            | Every Server Action: swipe, undo, more cards, binder, onboarding      |
| `api/games/[appid]/details/route.ts`    | `GET`: a card's back (specs, media, latest patch), CDN-cacheable      |
| `api/health/route.ts`                   | `GET`: is the database reachable?                                     |
| `_lib/session.ts`                       | Reads and writes the session cookie. The `_` keeps it out of routing. |
| `layout.tsx`, `fonts.ts`, `globals.css` | The HTML shell, typefaces and design tokens                           |

## `src/components/`: what you see

| Folder        | Components                                                                                                              |
| ------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `card/`       | `GameCard` (the full card), `MiniCard` (binder pockets, the picker)                                                     |
| `deck/`       | `Deck` (the playmat and HUD), `StackCard` (one draggable card), `CardBack`, `Gallery`, `HoloReveal`, `details-cache.ts` |
| `binder/`     | `Binder`: pages, sleeves, sorting, page turns                                                                           |
| `onboarding/` | `StarterPicks`: the "pick 3 games you love" screen                                                                      |
| `steam/`      | `useOpenGame`: opens a game in the Steam app or on the website, and shows a notice if a tab was blocked                 |
| (root)        | `MotionPreference`: the ✦ toggle's state                                                                                |

## `src/lib/`: the logic

| Folder         | Job                                                                                 | Built in |
| -------------- | ----------------------------------------------------------------------------------- | -------- |
| `db/`          | The Drizzle schema (every table) and the connection pool                            | M0–M2    |
| `steam/`       | Steam clients (validated with Zod) and `open.ts` (app-first opening)                | M1–M2    |
| `catalog/`     | The ingest pipeline: extract, transform, load, then TF-IDF scores                   | M1       |
| `cards/`       | What a card shows (`card.ts`: rarity, stars, price) and the queries that load cards | M2       |
| `deck/`        | Dealing cards (`deck.ts`) and saving swipes (`swipes.ts`)                           | M2       |
| `details/`     | A card's back: specs, media, patch freshness, cached from Steam                     | M2       |
| `session/`     | Guest sessions: random tokens, stored as hashes                                     | M2       |
| `progression/` | XP, levels and achievements: pure rules plus their storage                          | M2       |
| `binder/`      | Loading the binder; sorting and paging it                                           | M2       |
| `onboarding/`  | Starter choices, game search, saving picks                                          | M2       |
| `sfx/`         | The nine synthesized sounds                                                         | M2       |
| (root)         | `env.ts` (validated environment variables), `haptics.ts`, `motion-preference.ts`    | M0–M2    |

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
```

The files, in that order:

1. `src/components/deck/StackCard.tsx`: `onDragEnd` decides want, pass or flip.
2. `src/components/deck/Deck.tsx`: removes the card at once (optimistic), calls the action, and tracks the save.
3. `src/app/actions.ts`: `swipeAction`.
4. `src/app/_lib/session.ts`: `requireUserId`, which creates the guest if there's no session yet.
5. `src/lib/deck/swipes.ts`: `recordSwipe`.
6. `src/lib/progression/store.ts` and `progression.ts`: XP and achievements.

## Where to look when...

| You want to change...          | Look in                                              |
| ------------------------------ | ---------------------------------------------------- |
| Which games get dealt          | `src/lib/deck/deck.ts` (one SQL query)               |
| How a card looks               | `src/components/card/` and [design.md](design.md)    |
| Swipe distances, springs       | The constants at the top of `StackCard.tsx`          |
| A sound                        | `src/lib/sfx/sfx.ts`                                 |
| XP, levels, achievements       | `src/lib/progression/progression.ts` (and its tests) |
| A table                        | `src/lib/db/schema.ts`, then `pnpm db:generate`      |
| Which games are in the catalog | `src/lib/catalog/normalize.ts`                       |
