# Architecture

> **Status:** updated at the end of each milestone to match what was actually built. **Built so far:** M0 (app, database connection, CI, deploys), M1 (the catalog pipeline and its tables), M2 (the deck, guest sessions, the binder, onboarding), M3 (Sign in through Steam, the library and wishlist import), M4 (the recommender) and M5 (Gamer Type: the engine, stored results, the player card and share links) and M6 (error and empty states, the speed work, browser tests in CI, the production address). This is the state at launch. Anything that differs from the plan gets a decision record.

## The system in one picture

```mermaid
flowchart LR
  subgraph client [Your phone or laptop]
    UI[Wishdeck web app]
    SC[Steam app or store page]
  end

  subgraph vercel [Vercel]
    APP[Next.js server<br/>pages + API routes]
    REC[Recommender]
    GT[Gamer Type engine]
    AUTH[Steam sign-in]
  end

  subgraph gha [GitHub Actions]
    ING[Catalog ingestion<br/>nightly]
    CI[CI: checks + browser tests<br/>every push and pull request]
  end

  DB[(Neon Postgres)]
  CIDB[(Neon branch<br/>one per CI run)]
  SAPI[Steam Web API<br/>player data]
  STORE[Steam store APIs<br/>GetAppList, GetItems, GetTagList]
  OID[Steam OpenID login]

  UI <-->|HTTPS| APP
  APP --> REC
  APP --> GT
  APP --> AUTH
  REC --> DB
  GT --> DB
  APP --> DB
  AUTH <--> OID
  APP -->|library + wishlist import| SAPI
  ING --> STORE
  ING --> DB
  CI -->|copy, test, delete| CIDB
  DB -.->|copy-on-write| CIDB
  UI -->|tap a card| SC
```

There are **two separate paths for Steam data**, and that split is the most important idea here:

1. **The catalog path (offline, nightly).** A script running on GitHub Actions collects _game_ data (names, banners, prices, reviews, tags) into our own database, 200 games per Steam call. Users never wait on it.
2. **The player path (live, on sign-in).** When someone signs in, the server fetches _their_ data (profile, library, wishlist) from the official Steam Web API. That's a few calls per user, well within the limits.

So when you swipe, nothing calls Steam at all. Cards come from our database, which is why they load instantly.

## Components

| Component         | Where it runs                                         | Job                                                            | Decision                                                                                                                                                                                             |
| ----------------- | ----------------------------------------------------- | -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Web app (UI)      | Browser                                               | Swipe deck, want-list binder, Gamer Type card                  | [0001](decisions/0001-platform-responsive-web.md), [0009](decisions/0009-visual-direction-collectible-card.md)                                                                                       |
| Next.js server    | Vercel functions                                      | Renders pages, serves the deck, records swipes, holds secrets  | [0002](decisions/0002-stack-nextjs-typescript.md)                                                                                                                                                    |
| Steam sign-in     | Next.js server                                        | OpenID 2.0 login, sessions, merging guest data into an account | [0004](decisions/0004-accounts-guest-first-steam-optional.md), [0025](decisions/0025-guest-merge-newest-swipe-wins.md)–[0028](decisions/0028-private-profiles-name-the-exact-setting.md)             |
| Recommender       | Next.js server (in memory)                            | Ranks games for one user from tag vectors                      | [0006](decisions/0006-recommender-tag-vectors.md), [0032](decisions/0032-m4-recommender-in-typescript-weighted-sampling.md), [0033](decisions/0033-popularity-prior-and-hidden-gem-slot.md)          |
| Gamer Type engine | Next.js server                                        | Computes stats, picks an archetype, fills in the copy          | [0007](decisions/0007-gamer-type-handwritten-archetypes.md), [0034](decisions/0034-m5-gamer-type-scored-rules-stored-results.md), [0035](decisions/0035-player-card-page-and-provisional-on-view.md) |
| Catalog ingestion | GitHub Actions (`pnpm ingest`, also runnable locally) | Builds and refreshes the game catalog                          | [0005](decisions/0005-catalog-prebuilt-ingestion.md), [0014](decisions/0014-catalog-from-steam-getitems.md)                                                                                          |
| Postgres          | Neon                                                  | The single source of truth for games, users, swipes            | [0008](decisions/0008-hosting-vercel-neon.md)                                                                                                                                                        |
| CI                | GitHub Actions                                        | Lint, types, unit tests, build; browser tests on a Neon branch | [0024](decisions/0024-browser-tests-playwright-axe.md), [0036](decisions/0036-m6-two-prs-neon-branch-ci-throttled-speed-test.md)                                                                     |

## Key flows

### Getting a deck and swiping (built in M2, recommender in M4)

```mermaid
sequenceDiagram
  participant B as Browser
  participant S as Next.js server
  participant D as Postgres

  B->>S: GET / (with the session cookie, if any)
  S->>D: find the session by the token's hash
  opt First visit
    S-->>B: the starter picks: 30 well-known games + search<br/>(cached for everyone, and the recommender's catalog starts loading)
    B->>S: saveStarterPicksAction([3 games])
    S->>D: create the guest + session, save the picks
  end
  S->>S: catalog vectors, cached in memory (loaded from Postgres every 6 h)
  S->>D: dealCards: your signals (library, wishlists, swipes, picks)
  S->>S: taste vector, rank, deal 7 matches + 1 hidden gem + 2 wildcards
  S-->>B: 10 cards, streamed into the prerendered page
  B->>B: swipe: the card leaves at once
  B->>S: swipeAction({ appid, direction })
  S->>D: swipe + want-list row (one transaction), XP, achievements
  S-->>B: the XP total + any new achievements
  B->>S: moreCardsAction, when 4 cards are left
```

- **No API routes for the deck.** The browser calls Server Actions (`src/app/actions.ts`), which Next.js turns into POST requests. Each one validates its input with Zod first.
- **Optimistic UI:** the deck moves on before the server answers, so swiping never waits on the network. Pages rendered on the server, like the binder, must wait for saves still in flight; the Binder link does ([0021](decisions/0021-binder-and-per-card-steam-handoff.md)).
- **A failed save is undone, not hidden** (M6). If a swipe never reaches the server, the card comes back on top with its XP taken back and a "Not saved" notice. If more cards don't arrive, the deck says "No answer" and offers "Deal again"; if nothing is left to deal, "You've seen them all". All the dead ends are in [build guide 06](build-guide/06-polish-and-launch.md#loading-empty-and-error-states).
- **The first visit is built for speed** (M6). The starter grid is cached for everyone, its art loads in two waves, and the recommender's catalog loads while the visitor chooses, so "Deal my deck" finds it in memory. A throttled browser test holds this under 10 seconds on a phone over Slow 4G.
- **The recommender runs in the server's memory** ([0032](decisions/0032-m4-recommender-in-typescript-weighted-sampling.md)): the catalog's tag vectors are cached per server instance, your taste vector is rebuilt from your signals on every deal (one query), and every card carries the reason it was dealt. The math is in [build guide 04](build-guide/04-recommender.md).

### Signing in through Steam (built in M3)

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

- **Nothing in the callback is trusted until Steam confirms it.** The eight checks, and the forged login each one stops, are in [0026](decisions/0026-steam-openid-hand-rolled-verifier.md).
- **Sign-in never waits on the Web API.** The import runs on `/import` after the session exists, so a slow or down Steam can't break signing in ([0027](decisions/0027-steam-import-screen-and-refresh.md)).
- **The merge** (a guest signing in to an account that already has data): the newest swipe per game wins ([0025](decisions/0025-guest-merge-newest-swipe-wins.md)).
- **Refreshing:** "Refresh from Steam" in the account menu (at most once a minute), and a background re-import with `after()` when the last one is over a day old.
- **Private profiles** are told apart and explained, with steps ([0028](decisions/0028-private-profiles-name-the-exact-setting.md)).

### Catalog ingestion (built in M1)

```mermaid
flowchart TD
  A[GetAppList: every game ID<br/>full scan, or only those changed since last run] --> B[Batches of 200 IDs]
  B --> C[GetItems: name, art, price, reviews, tags]
  C --> D[Validate with Zod]
  D --> E{Catalog rules:<br/>game, visible, not adult-only,<br/>5+ tags, 500+ reviews}
  E -->|qualifies| F[(Upsert only changed rows)]
  E -->|no longer qualifies| G[(Mark delisted)]
  F --> H[Save resume cursor]
  G --> H
  H -->|next batch| B
  H -->|all done| I[Derive: tag IDF, tag scores, popularity ranks]
```

- **Full scan** (`pnpm ingest full`, Sundays): every game on Steam. It saves a cursor after each batch, so a killed run resumes where it stopped.
- **Nightly** (`pnpm ingest`, every day): only games Steam changed since the last run, plus a price and review refresh for every catalog game.

## Deploying and testing

```mermaid
flowchart LR
  PR[Push or pull request] --> CHK[check job:<br/>lint, format, types,<br/>unit tests, build]
  PR --> E2E[e2e job]
  E2E --> NB[create a Neon branch<br/>ci/run-id, expires in 2 h]
  NB --> MIG[migrate it]
  MIG --> PW[production build +<br/>every browser test,<br/>speed test included]
  PW --> DEL[delete the branch,<br/>pass or fail]
  PR --> VP[Vercel preview deploy]
  MAIN[Merge to main] --> PROD[Vercel production:<br/>wishdeck-app.vercel.app]
```

- **Production** is `https://wishdeck-app.vercel.app`, a free Vercel name ([0036](decisions/0036-m6-two-prs-neon-branch-ci-throttled-speed-test.md)). The first address Vercel gave, `wishdeck-eight.vercel.app`, redirects there. `APP_ORIGIN` holds the address for two readers: Steam sign-in, which accepts logins only there, and `metadataBase`, which makes a shared card's preview image an absolute URL.
- **Every pull request gets a Vercel preview** with its own URL. Sign-in works there too, because Vercel's own deployment URLs are on the allowlist.
- **Browser tests in CI run against a copy of production**: a Neon branch made for the run, holding the real catalog, deleted at the end. Nothing a test writes reaches production, and two runs never share data. The job is skipped, not failed, when the repo has no Neon settings (a fork).
- **The speed test is the launch gate.** It runs in CI because GitHub's runners and the database are both in the US East, so the server's share matches what Vercel sees. First run: 9.2 s.

## Data model

The catalog tables were built in M1, the user tables in M2, and the Steam import tables in M3. The recommender (M4) adds no tables: your taste vector is rebuilt from your signals on every deal, so it can never go stale.

```mermaid
erDiagram
  games ||--o{ game_tags : "is tagged"
  tags ||--o{ game_tags : "labels"
  games ||--o| game_details : "card back"
  users ||--o{ sessions : "has"
  users ||--o{ swipes : "makes"
  users ||--o{ wishlist_items : "wants"
  users ||--o{ starter_picks : "loves"
  users ||--o{ user_achievements : "earned"
  users ||--o{ owned_games : "owns"
  users ||--o{ steam_wishlist : "imported"
  users ||--o| gamer_types : "is typed as"
  games ||--o{ swipes : "in"
  games ||--o{ wishlist_items : "in"
  games ||--o{ starter_picks : "in"

  games {
    int appid PK
    text name
    text short_description
    text header_image
    text capsule_image "portrait art, may be null"
    bool is_free
    int price_cents "US, null if free"
    int original_price_cents "set when discounted"
    smallint discount_pct
    int review_count
    smallint review_pct
    smallint review_score "1-9, drives rarity"
    text review_label
    timestamptz released_at
    text_array developers
    text_array publishers
    int_array content_descriptor_ids
    int popularity_rank "1 = most reviewed"
    timestamptz delisted_at "null while listed"
    timestamptz created_at
    timestamptz updated_at "changes only when data does"
  }
  tags {
    int id PK
    text name
    int game_count
    float idf
  }
  game_tags {
    int appid PK,FK
    int tag_id PK,FK
    int weight "Steam's raw weight"
    float score "normalized, for the recommender"
  }
  game_details {
    int appid PK,FK
    jsonb requirements "specs, from Steam on demand"
    jsonb media "screenshots + trailers"
    timestamptz requirements_fetched_at "refetched after 7 days"
    timestamptz latest_patch_at
    text latest_patch_title
    timestamptz patch_fetched_at "refetched after 1 day"
  }
  ingest_state {
    text key PK
    jsonb value "resume cursor, last run times"
  }
  rate_limits {
    text key PK "hash of limit and user or address"
    timestamptz window_start
    int hits
  }
  users {
    uuid id PK
    text steam_id UK "null for guests"
    int xp
    timestamptz onboarded_at "picked or skipped"
    timestamptz created_at
    timestamptz last_seen_at
    text persona_name "from Steam"
    text avatar_url "steamstatic.com only"
    timestamptz steam_imported_at "re-imported after a day"
    jsonb steam_import "what the last import could read"
  }
  sessions {
    text token_hash PK "SHA-256 of the cookie's token"
    uuid user_id FK
    timestamptz expires_at "a year"
  }
  starter_picks {
    uuid user_id PK,FK
    int appid PK,FK
  }
  user_achievements {
    uuid user_id PK,FK
    text achievement_id PK
    timestamptz unlocked_at
  }
  owned_games {
    uuid user_id PK,FK
    int appid PK "any Steam game, not only the catalog"
    int playtime_minutes
    int playtime_recent_minutes "last 2 weeks"
    timestamptz last_played_at
  }
  steam_wishlist {
    uuid user_id PK,FK
    int appid PK "any Steam game"
    int priority
    timestamptz added_at
  }
  swipes {
    uuid user_id FK
    int appid FK
    text direction "want or pass"
    timestamptz created_at
  }
  wishlist_items {
    uuid user_id FK
    int appid FK
    timestamptz created_at
    timestamptz sent_to_steam_at
    timestamptz confirmed_on_steam_at
  }
  gamer_types {
    uuid user_id PK
    text primary "archetype id"
    text modifier "may be null"
    boolean provisional "from swipes"
    jsonb features "the stats the words are rebuilt from"
    text share_code "random, null when not shared"
  }
```

Why the Steam wishlist and the Wishdeck want list are separate tables: one is _imported_ (Steam is the source of truth), the other is _ours_. Keeping them apart lets us show the "On Steam" mark by comparing the two after each import.

`owned_games` and `steam_wishlist` have **no foreign key to `games`**: a library holds games outside our catalog too. Storing them all keeps counts right, and a game that joins the catalog later is already known to be owned. Each import replaces both tables for that user ([0027](decisions/0027-steam-import-screen-and-refresh.md)).

## Code layout

```
repo root
├─ src/
│  ├─ app/                   Next.js routes: pages, Server Actions, API routes
│  │  ├─ page.tsx            the starter picks, then the swipe deck
│  │  ├─ binder/             the want list (ADR 0021)
│  │  ├─ import/             after signing in: the Steam import (ADR 0027)
│  │  ├─ design/             the live design specimen
│  │  ├─ actions.ts          every Server Action
│  │  ├─ api/                card details, health, auth/steam (sign-in)
│  │  ├─ me/                 your Gamer Type player card (M5)
│  │  └─ t/[code]/           a shared player card and its link preview (M5)
│  │  ├─ error.tsx, global-error.tsx, not-found.tsx   the error and 404 pages (M6)
│  ├─ components/            card/, deck/, binder/, onboarding/, account/, steam/, gamer-type/,
│  │                         site/ (playmat, footer), states/ (the shared dead-end message)
│  └─ lib/
│     ├─ steam/              typed Steam clients, OpenID verifier; opening a game
│     ├─ catalog/            the ingest pipeline
│     ├─ cards/ deck/        what a card shows; dealing and swiping
│     ├─ details/ binder/    the card's back; the binder
│     ├─ session/            sessions (hashed tokens)
│     ├─ account/            sign-in, guest merge, Steam import, privacy rules
│     ├─ progression/ sfx/   XP and achievements; sounds
│     ├─ onboarding/         starter picks and game search
│     ├─ recommender/        taste vectors, scoring, dealing, reasons, evaluation
│     ├─ gamer-type/         features, archetype rules, copy, storing and sharing (M5)
│     ├─ env.ts, site-url.ts validated environment; our public address
│     └─ db/                 Drizzle schema and connection
├─ scripts/                  the catalog ingest command line
├─ e2e/                      browser tests: Playwright + axe (ADR 0024), the speed test
├─ media/                    the script that makes the README's screenshots and GIF
├─ drizzle/                  SQL migrations
├─ docs/                     you are here
└─ .github/workflows/        CI (checks, browser tests on a Neon branch) + nightly ingestion
```

The [code tour](code-tour.md) goes through each folder.

The rule behind this layout: **`lib/` holds plain TypeScript with no React and no Next.js.** The recommender, the Gamer Type engine and the Steam clients can be unit-tested, and run from scripts, without a browser or a server.

Unit tests (Vitest) sit **next to the file they test**: `src/lib/env.ts` is tested by `src/lib/env.test.ts`. That way you notice a missing test immediately, and moving a file moves its test with it.

## Security notes

- **The Steam Web API key lives only in server environment variables** (`STEAM_API_KEY`). It never reaches the browser and is never committed (`.env.local` is git-ignored).
- **Every Steam login is verified** ([0026](decisions/0026-steam-openid-hand-rolled-verifier.md)). Local checks first: each field once, Steam's endpoint, `return_to` exactly ours, `claimed_id` matching `https://steamcommunity.com/openid/id/7656119<10 digits>`, the important fields signed, a nonce under 5 minutes old. Then Steam itself confirms the signature (`check_authentication`). Without this, anyone could forge a login as anyone.
- **Login CSRF is blocked by a one-time state** in an HttpOnly cookie and inside the signed `return_to`. A login started in someone else's browser can't sign you in to their account.
- **Only our own origins can start a sign-in.** `return_to` is built from an allowlist (`APP_ORIGIN`, Vercel's deployment URLs, loopback in development), never from a header alone.
- **Signing in replaces the session token** (session fixation defense), and signing out is a POST (a Server Action), so another site can't sign you out with a link.
- **We hold almost nothing sensitive.** We never see a Steam password and store no Steam tokens, only the public SteamID64.
- **Sessions** are a random 256-bit token in a cookie that JavaScript can't read (`HttpOnly`), only sent over HTTPS (`Secure`), with `SameSite=Lax` against cross-site request forgery. The database stores only the token's SHA-256 hash, so a leaked sessions table can't be used to log in (built in M2).
- **Every Server Action validates its input** with Zod. Anyone can send the POST request behind one, not just our pages.
- **Store text is rendered as text.** Steam descriptions contain HTML entities; we decode them and never inject raw HTML.
- **Our own routes and actions are rate-limited** ([0038](decisions/0038-rate-limits-postgres-fixed-window.md)), so a script can't use up the free Vercel and Neon quotas. A counter per person (by session, else by address) lives in the `rate_limits` table and resets each window; over the limit, an action returns a "slow down" answer the page shows as a message, and an API route answers 429. Steam refreshes keep their own one-a-minute limit. Page loads aren't limited; Vercel's firewall is the place for that if it's ever needed.

## Deliberately out of scope

- Writing anything to Steam: Steam doesn't allow it ([0003](decisions/0003-wishlist-in-app-with-steam-handoff.md)).
- Social features (friends, matching with other players). Interesting, but they multiply the privacy and moderation work.
- Payments of any kind.
