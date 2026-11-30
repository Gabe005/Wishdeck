# Architecture

> **Status: planned design.** Written before any code exists, and updated at the end of each milestone to match what was actually built. Anything that differs from this plan gets a decision record.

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

  subgraph gha [GitHub Actions, nightly]
    ING[Catalog ingestion]
  end

  DB[(Neon Postgres)]
  SAPI[Steam Web API]
  STORE[Steam store endpoints]
  SPY[SteamSpy]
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
  ING --> SPY
  ING --> DB
  UI -->|tap a card| SC
```

There are **two separate paths for Steam data**, and that split is the most important idea here:

1. **The catalog path (offline, nightly).** A script running on GitHub Actions slowly collects _game_ data (names, banners, prices, reviews, tags) into our own database. Users never wait on it, and it's the only thing that talks to the strictly rate-limited store endpoints.
2. **The player path (live, on sign-in).** When someone signs in, the server fetches _their_ data (profile, library, wishlist) from the official Steam Web API. That's a few calls per user, well within the limits.

So when you swipe, nothing calls Steam at all. Cards come from our database, which is why they load instantly.

## Components

| Component         | Where it runs                                       | Job                                                            | Decision                                                                                                       |
| ----------------- | --------------------------------------------------- | -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Web app (UI)      | Browser                                             | Swipe deck, want-list binder, Gamer Type card                  | [0001](decisions/0001-platform-responsive-web.md), [0009](decisions/0009-visual-direction-collectible-card.md) |
| Next.js server    | Vercel functions                                    | Renders pages, serves the deck, records swipes, holds secrets  | [0002](decisions/0002-stack-nextjs-typescript.md)                                                              |
| Steam sign-in     | Next.js server                                      | OpenID 2.0 login, sessions, merging guest data into an account | [0004](decisions/0004-accounts-guest-first-steam-optional.md)                                                  |
| Recommender       | Next.js server (in memory)                          | Ranks games for one user from tag vectors                      | [0006](decisions/0006-recommender-tag-vectors.md)                                                              |
| Gamer Type engine | Next.js server                                      | Computes stats, picks an archetype, fills in the copy          | [0007](decisions/0007-gamer-type-handwritten-archetypes.md)                                                    |
| Catalog ingestion | GitHub Actions (and locally for the first backfill) | Builds and refreshes the game catalog                          | [0005](decisions/0005-catalog-prebuilt-ingestion.md)                                                           |
| Postgres          | Neon                                                | The single source of truth for games, users, swipes            | [0008](decisions/0008-hosting-vercel-neon.md)                                                                  |

## Key flows

### Getting a deck and swiping

```mermaid
sequenceDiagram
  participant B as Browser
  participant S as Next.js server
  participant R as Recommender
  participant D as Postgres

  B->>S: GET /api/deck (session cookie)
  S->>D: load taste vector + games already owned/swiped
  S->>R: rank the candidate pool
  R-->>S: top 10, including 1-2 wildcards, each with a reason
  S-->>B: 10 cards (next batch is prefetched before you run out)
  B->>S: POST /api/swipes {appid, direction}
  S->>D: save the swipe (+ add to want list if right)
  S->>D: nudge the taste vector
```

The browser updates the deck _before_ the server answers (an "optimistic UI"), so swiping never waits on the network. If the request fails, the swipe is queued and retried.

### Signing in through Steam

```mermaid
sequenceDiagram
  participant B as Browser
  participant S as Next.js server
  participant C as Steam OpenID login
  participant A as Steam Web API

  B->>S: GET /api/auth/steam
  S-->>B: redirect to Steam's own login page
  B->>C: you log in on steamcommunity.com (we never see your password)
  C-->>B: redirect back with signed openid.* parameters
  B->>S: GET /api/auth/steam/callback?openid.*
  S->>C: check_authentication: is this signature genuine?
  C-->>S: is_valid: true
  S->>S: read SteamID64, merge guest data, set session cookie
  S->>A: GetPlayerSummaries, GetOwnedGames, GetWishlist
  A-->>S: profile, library + playtime, wishlist
  S-->>B: back to the deck, now personalized
```

### Nightly catalog refresh

```mermaid
flowchart TD
  A[Seed list: popular game IDs from SteamSpy] --> B{Pick the stalest games}
  B --> C[Store appdetails: name, banner, price, summary]
  B --> D[Store appreviews: review summary]
  B --> E[SteamSpy: user tags + vote counts]
  C & D & E --> F[Validate with Zod + normalize]
  F --> G[(Upsert into Postgres)]
  G --> H[Recompute tag IDF + game vectors]
```

## Data model (draft)

Finalized in M1 (catalog tables) and M3 (user tables).

```mermaid
erDiagram
  games ||--o{ game_tags : "is tagged"
  tags ||--o{ game_tags : "labels"
  users ||--o{ owned_games : "owns"
  users ||--o{ steam_wishlist : "imported"
  users ||--o{ swipes : "makes"
  users ||--o{ wishlist_items : "wants"
  games ||--o{ owned_games : "in"
  games ||--o{ steam_wishlist : "in"
  games ||--o{ swipes : "in"
  games ||--o{ wishlist_items : "in"

  games {
    int appid PK
    text name
    text short_description
    text header_image
    int price_cents
    int discount_pct
    bool is_free
    text review_desc
    int review_pct
    int review_total
    int popularity_rank
    timestamptz details_at
    timestamptz reviews_at
    timestamptz tags_at
  }
  tags {
    int id PK
    text name
    float idf
  }
  game_tags {
    int appid FK
    int tag_id FK
    int votes
    float weight
  }
  users {
    uuid id PK
    text steam_id UK "null for guests"
    text persona_name
    text avatar_url
    text visibility
    jsonb taste_vector
    timestamptz imported_at
  }
  owned_games {
    uuid user_id FK
    int appid FK
    int playtime_minutes
    timestamptz last_played_at
  }
  steam_wishlist {
    uuid user_id FK
    int appid FK
    timestamptz added_at
  }
  swipes {
    uuid user_id FK
    int appid FK
    text direction "want or pass"
    text source "deck or onboarding"
    timestamptz created_at
  }
  wishlist_items {
    uuid user_id FK
    int appid FK
    timestamptz created_at
    timestamptz sent_to_steam_at
    timestamptz confirmed_on_steam_at
  }
```

Why the Steam wishlist and the Wishdeck want list are separate tables: one is _imported_ (Steam is the source of truth), the other is _ours_. Keeping them apart lets us show the "On Steam" mark by comparing the two after each import.

## Planned code layout

```
repo root
├─ src/
│  ├─ app/                   Next.js routes: pages + API route handlers
│  │  ├─ page.tsx            the swipe deck
│  │  ├─ wishlist/           the binder + Send to Steam
│  │  ├─ me/                 your Gamer Type player card
│  │  └─ api/                deck, swipes, auth, health
│  ├─ components/            Card, Deck, Binder, PlayerCard, ...
│  ├─ lib/
│  │  ├─ steam/              typed clients, one file per Steam endpoint
│  │  ├─ recommender/        vectors, scoring, wildcards, reasons
│  │  ├─ gamer-type/         features, archetype rules, copy
│  │  ├─ auth/               OpenID verification + sessions
│  │  └─ db/                 Drizzle schema, migrations, queries
│  └─ styles/                design tokens
├─ scripts/ingest/           the catalog pipeline
├─ tests/                    end-to-end tests (Playwright, from M2)
├─ docs/                     you are here
└─ .github/workflows/        CI + nightly ingestion
```

The rule behind this layout: **`lib/` holds plain TypeScript with no React and no Next.js.** The recommender, the Gamer Type engine and the Steam clients can be unit-tested, and run from scripts, without a browser or a server.

Unit tests (Vitest) sit **next to the file they test**: `src/lib/env.ts` is tested by `src/lib/env.test.ts`. That way you notice a missing test immediately, and moving a file moves its test with it.

## Security notes

- **The Steam Web API key lives only in server environment variables** (`STEAM_API_KEY`). It never reaches the browser and is never committed (`.env.local` is git-ignored).
- **Every Steam login is verified.** The server sends the signed response back to Steam (`check_authentication`) and checks that `openid.claimed_id` matches `https://steamcommunity.com/openid/id/<17 digits>` and that `openid.return_to` is our own URL. Without this check, anyone could forge a login as anyone.
- **We hold almost nothing sensitive.** We never see a Steam password and store no Steam tokens, only the public SteamID64.
- **Sessions** are signed cookies that JavaScript can't read (`HttpOnly`), are only sent over HTTPS (`Secure`), and use `SameSite=Lax` to stop cross-site request forgery.
- **Store text is rendered as text.** Steam descriptions contain HTML entities; we decode them and never inject raw HTML.
- **Our own API routes are rate-limited**, so a script can't burn through the free tiers.

## Deliberately out of scope

- Writing anything to Steam: Steam doesn't allow it ([0003](decisions/0003-wishlist-in-app-with-steam-handoff.md)).
- Social features (friends, matching with other players). Interesting, but they multiply the privacy and moderation work.
- Payments of any kind.
