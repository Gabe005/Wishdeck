# 01. The Steam catalog

> Milestone 1 · [Roadmap](../roadmap.md#m1-steam-data--catalog) · Decisions: [0005](../decisions/0005-catalog-prebuilt-ingestion.md), [0014](../decisions/0014-catalog-from-steam-getitems.md)

## Goal

At the end of this chapter, your Neon database holds **a catalog of thousands of Steam games**: 8,193 after the first full scan at ≥1,000 reviews, and about 12,400 once the next full scan applies the ≥500 threshold. Each game has everything a swipe card needs: name, banner art, price (or "free"), review rating, a short summary, and up to 20 weighted user tags. On top of that, every tag carries a score the recommender (Milestone 4) can use directly.

The catalog keeps itself fresh. GitHub Actions refreshes it every night, and scans all of Steam every Sunday. The pipeline also has three properties worth being able to explain:

- **Resumable:** kill it at any point, and the next run picks up where it stopped.
- **Idempotent:** running it twice in a row changes nothing the second time.
- **Defensive:** if Steam changes its data format, it stops with a clear message instead of quietly saving bad data.

## Concepts you need

**A spike.** A short, throwaway experiment that answers a question before you commit to a design. Ours called every candidate Steam endpoint for real. It changed the whole plan: one endpoint (`GetItems`) turned out to return everything for 250 games per call, so the "three calls per game, hours of runtime" design in ADR 0005 was replaced by [ADR 0014](../decisions/0014-catalog-from-steam-getitems.md). Always spike undocumented APIs.

**ETL (extract, transform, load).** The classic shape of a data pipeline:

- **extract:** fetch from Steam;
- **transform:** validate, clean up and apply the catalog rules;
- **load:** write to Postgres.

Each stage lives in its own folder:

| Folder                         | What's in it                           |
| ------------------------------ | -------------------------------------- |
| `src/lib/steam/`               | Extract: the Steam clients             |
| `src/lib/catalog/normalize.ts` | Transform: the catalog rules           |
| `src/lib/catalog/store.ts`     | Load: the database writes              |
| `src/lib/catalog/pipeline.ts`  | Orchestration: ties the three together |

**Validating at the boundary.** Data from outside your system is untrusted until checked. Every Steam response goes through a Zod schema the moment it arrives. If Steam changes `GetItems` (it's undocumented, so it could), we get "unexpected response shape at `reviews.summary_filtered.review_count`" rather than thousands of rows of garbage.

**Fixtures as contract tests.** `src/lib/steam/__fixtures__/` holds trimmed copies of real Steam responses. Tests run the schemas and rules against them, so the tests describe what Steam _actually_ sends, not what we imagine it sends.

**Being polite to an API.** Three habits keep us from hammering Steam:

- **One request at a time,** at least a second apart.
- **Exponential backoff:** after a "slow down" (HTTP 429) or a server error, wait 2 s, then 4 s, then 8 s.
- **Jitter:** a little randomness on those waits, so many clients don't all retry at the same instant.

Errors that retrying can't fix (400, 403, 404) fail immediately.

**Idempotency.** An operation is idempotent if doing it twice has the same effect as doing it once. Our upsert ("insert, or update if it exists") only updates a row when its data actually changed:

```sql
insert into games (...) values (...)
on conflict (appid) do update set ...
where (games.name, games.price_cents, ...) is distinct from (excluded.name, excluded.price_cents, ...)
```

`excluded` is the row we tried to insert. `is distinct from` is `<>` that also treats `NULL` sensibly. Unchanged rows aren't touched, so `updated_at` really means "when Steam's data last changed".

**Resumability (checkpointing).** After every batch of 200, the full scan saves the last app ID it finished (the cursor) in the `ingest_state` table. A restarted scan skips everything at or below the cursor. Since every write is idempotent, redoing a half-finished batch is harmless.

**Soft deletes.** A game that stops qualifying (removed from the store, hidden...) isn't deleted. It gets a `delisted_at` timestamp. From Milestone 2, swipes will point at games, and deleting a game would break them.

**TF-IDF scores.** Each game-tag pair gets a score, as [ADR 0006](../decisions/0006-recommender-tag-vectors.md) describes: (the tag's weight ÷ the game's top tag weight) × the tag's IDF, then scaled so each game's scores form a vector of length 1. IDF (inverse document frequency) is `ln(total games ÷ games with this tag)`. A tag on half the catalog (like "Singleplayer") gets a low IDF; a rare, specific one (like "Souls-like") gets a high IDF. All of this runs in SQL after each ingest (`deriveScores`).

**Migrations.** The schema is TypeScript in `src/lib/db/schema.ts`. `pnpm db:generate` compares it with the last migration and writes the difference as a SQL file in `drizzle/`. `pnpm db:migrate` applies any SQL files not yet applied. Migrations use the **direct** connection string, because Neon's pooler can break the session features migration tools rely on ([ADR 0013](../decisions/0013-db-driver-node-postgres.md)).

## Steps

### 1. Spike the data sources

Small throwaway scripts called each endpoint once and saved the raw responses. The results are recorded in [steam-api.md](../steam-api.md):

- `GetItems` returns full card data for 250 games per call (500 fails: the URL gets too long);
- `appreviews` returns an HTML page;
- the old app list endpoint is gone;
- the current one needs our key.

ADR 0014 records the choice that followed.

### 2. Define the tables and migrate

```powershell
pnpm add -D drizzle-kit tsx
pnpm db:generate --name init_catalog   # writes drizzle/0000_init_catalog.sql
pnpm db:migrate                        # applies it to Neon (direct connection)
```

There are four tables: `games`, `tags`, `game_tags` (with a composite primary key `(appid, tag_id)`) and `ingest_state`. Columns are explained in [the data model](../architecture.md#data-model).

### 3. Write the Steam clients

- `src/lib/steam/http.ts`: one polite, validated GET with retries.
- `src/lib/steam/schemas.ts`: Zod schemas written from the real responses. Note `z.coerce.number()` for prices, which Steam sends as strings (`"1499"`).
- `src/lib/steam/client.ts`: `fetchStoreItems` (batches of 200), `fetchTagList`, `iterateAppList` (an async generator yielding 10,000 IDs per page).

### 4. Write the catalog rules

`src/lib/catalog/normalize.ts` turns a Steam item into a `CatalogGame`, or into a named reason it was left out. A game qualifies if it:

- exists, is visible, and is a game (`type 0`);
- isn't adult-only (content descriptor 3);
- has at least 5 tags, a banner, and either a price or "free";
- has at least **500 reviews** (see step 7 for how that number was chosen, and corrected).

### 5. Write the database layer

`src/lib/catalog/store.ts`:

- `upsertGames`: idempotent, and reports inserted vs updated using Postgres's `xmax = 0` trick;
- `syncGameTags`: computes a diff, then writes only the changes;
- `delistGames` and `deriveScores`.

### 6. Orchestrate

`src/lib/catalog/pipeline.ts` has three run modes:

- `runFullScan`: all games, resumable;
- `runNightly`: changed games plus a price refresh of the catalog;
- `runApps`: specific IDs, no key needed.

`scripts/ingest.ts` is the command line.

### 7. Pick the review threshold from data

The target was a catalog of 10–20k games. First, a sample of 2,000 of Steam's 202,904 games estimated the size at each threshold, and **1,000** was picked. Then the real full scan disagreed:

| Minimum reviews | Sample estimate | Real full scan                                     |
| --------------- | --------------- | -------------------------------------------------- |
| 500             | ~21,300         | **~12,400** (projected from the scan's own counts) |
| 1,000           | ~14,200         | **8,193**                                          |
| 2,000           | ~10,450         | ~5,300                                             |

The sample was biased (see "What can go wrong": the shuffle was the culprit), so the threshold was lowered to **500**. That lands about 12,400 games in the target range, once the next full scan picks them up.

The lesson: an estimate is a guess until it meets real data. Check it, and correct course in the open.

### 8. Run it

```powershell
pnpm ingest full        # the first full scan
pnpm catalog:stats      # check the result
```

### 9. Schedule it

`.github/workflows/ingest.yml` runs `pnpm ingest` every night at 08:17 UTC and a full scan on Sundays. It needs three repository secrets (see [Your steps](#your-steps-github-secrets)).

## Code walkthrough

Read in this order:

1. **`src/lib/steam/__fixtures__/get-items.json`.** Look at real data first: a game, a free game, a discount, and a missing app (`success: 15`, `appid: 0`).
2. **`src/lib/steam/schemas.ts`.** Each field's comment says what real responses showed. Items are validated _one by one_ in `client.ts`, so a single odd item doesn't discard its 199 neighbors; if more than 10% are odd, the run stops.
3. **`src/lib/steam/http.ts`.** Note that the response body is downloaded _inside_ the retry `try` (see "What can go wrong"), and that errors use a label, never the URL, because some URLs contain the API key.
4. **`src/lib/catalog/normalize.ts`.** The rule order matters for the "left out" statistics. `buildAssetUrl` handles file names that contain hash folders.
5. **`src/lib/catalog/tags.ts`.** A small pure diff. It's why re-running writes zero tag rows.
6. **`src/lib/catalog/store.ts`.** The `is distinct from` upsert, the `xmax` trick, and three set-based SQL updates in `deriveScores`, each guarded so unchanged values aren't rewritten.
7. **`src/lib/catalog/pipeline.ts`.** `processBatch` is the heart of it; `runFullScan` adds the cursor.
8. **`.github/workflows/ingest.yml`.** Two crons, `concurrency` so ingests never overlap, and the mode passed through an environment variable (never pasted into the shell command) so an input can't inject code.

## Verify it works

```powershell
pnpm test               # 37 tests, including the real-response fixtures
pnpm ingest full        # first run: about an hour from far away, faster on GitHub Actions
pnpm catalog:stats      # the done-when checks
pnpm ingest             # nightly: a few minutes
```

### Results of the first full scan (2026-11-30, run from a PC far from the database)

**Done-when checks (`pnpm catalog:stats`):**

```
✓ at least 5,000 games (8,193)
✓ every game has at least 5 tags (minimum: 5)
✓ every game has a banner (0 missing)
✓ every game has a price or is free (0 missing)
✓ every game has a review summary (0 missing)
```

**The scan:** 202,904 games on Steam, checked in 1,015 batches. That's about 58 minutes for the resumed part, plus a few before the kill. **0 items failed schema validation.**

**Why games were left out** (resumed part, 197,504 apps):

| Reason                                                     | Count  |
| ---------------------------------------------------------- | ------ |
| Too few reviews (under 1,000)                              | 98,191 |
| No reviews at all                                          | 74,315 |
| Adult-only                                                 | 9,962  |
| Too few tags                                               | 8,009  |
| Not found / no art / not purchasable / hidden / not a game | 423    |

**Rarity tiers** (the card frame, from the review rating):

| Tier   | Rating                           | Games |
| ------ | -------------------------------- | ----- |
| Holo   | Overwhelmingly Positive          | 1,308 |
| Gold   | Very Positive                    | 4,571 |
| Silver | Mostly Positive                  | 1,339 |
| Bronze | Mixed                            | 923   |
| Common | Mostly / Overwhelmingly Negative | 52    |

"Positive" (without "Very") never appears, because Steam only gives that label to games with fewer than 50 reviews.

**IDF at work:** "Singleplayer" is on 6,439 of 8,193 games, so its IDF is 0.24 and it barely affects taste. "Multiplayer" (3,177 games) scores 0.95, and rarer tags score much higher.

### The resume test

The scan was **hard-killed** at batch 20, the process stopped with no chance to clean up. At that point:

- the saved cursor was app 365,860;
- 37 rows existed past it, from the half-finished batch plus 3 earlier test games.

The restart printed `Resuming the full scan started 2026-11-30T06:45:13.770Z, after app 365860.`, redid the half-finished batch without creating duplicates, and finished: `Summary (complete)`.

### The idempotency test

| Run                                   | Result                                                                                |
| ------------------------------------- | ------------------------------------------------------------------------------------- |
| `pnpm ingest apps <5 games>` twice    | 2nd run: **0 new, 0 updated, 0 tag rows**, and `updated_at` still equals `created_at` |
| Nightly #1, right after the full scan | 123 changed games + 8,193 catalog games → 0 new, 42 updated (3.1 min)                 |
| Nightly #2, right after #1            | 0 new, 6 updated, 183 tag rows (2.6 min)                                              |

Were nightly #2's writes real changes or a bug? Two checks answered it:

1. Fetching the same 200 games twice, 5 seconds apart, gave **identical** tags, weights and fields. Steam's answers are consistent.
2. Comparing every catalog game's stored tags with Steam's, without writing anything, found **33 games whose tag weights had moved since the last run, and no other kind of difference**. Players tag popular games all the time.

So every write was a genuine change on Steam. Identical data produces zero writes.

## Your steps: GitHub secrets

The nightly job needs three secrets. On GitHub: **Settings → Secrets and variables → Actions → New repository secret**. Add each one, copying the values from your `.env.local`:

| Name                    | Value                                                    |
| ----------------------- | -------------------------------------------------------- |
| `DATABASE_URL`          | Your pooled Neon connection string                       |
| `DATABASE_URL_UNPOOLED` | Your direct Neon connection string (used for migrations) |
| `STEAM_API_KEY`         | Your Steam Web API key                                   |

Once the milestone is merged, run it by hand from the **Actions** tab: **Catalog ingest → Run workflow**.

## What can go wrong

All of these happened while building this milestone:

| Symptom                                                                    | Cause                                                                                                                                                                                                                                                        | Fix                                                                                                                                                |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GetAppList (page 3): response was not JSON`, with HTTP 200                | App-list pages of 50,000 are about 5 MB. One stalled past the 30-second timeout _while downloading_, and the half-read body failed to parse                                                                                                                  | The body is now read inside the retry block, so a stall is retried as a network error; pages are 10,000 apps (about 1 MB) with a 60-second timeout |
| `appreviews` returns an HTML page                                          | Steam serves the store page for it (Nov 2026)                                                                                                                                                                                                                | Not used: `GetItems` includes the review summary                                                                                                   |
| `ISteamApps/GetAppList/v2` returns 404                                     | Retired by Steam                                                                                                                                                                                                                                             | `IStoreService/GetAppList/v1` (needs the key)                                                                                                      |
| The script says `STEAM_API_KEY` is missing right after you added it        | The file wasn't saved; or a strict check (`^STEAM_API_KEY=`) missed `STEAM_API_KEY =` with a space                                                                                                                                                           | Save the file. Node's env loader trims the space, so the line still works                                                                          |
| `EBUSY`/`UNKNOWN` error writing `package.json`                             | Another program (an editor or an indexer) had the file open for a moment                                                                                                                                                                                     | Retry; edit through the editor                                                                                                                     |
| A test fails with "Body has already been used"                             | A mocked `fetch` returned the _same_ `Response` object on every call, and a body can only be read once                                                                                                                                                       | `mockImplementation(async () => new Response(...))` creates a fresh one per call                                                                   |
| `pg` prints a "SECURITY WARNING" about `sslmode`                           | `pg`'s next major version will treat `sslmode=require` more weakly                                                                                                                                                                                           | `withVerifiedSsl()` pins `sslmode=verify-full`                                                                                                     |
| `curl` output is unreadable binary                                         | Steam gzips its responses                                                                                                                                                                                                                                    | `curl --compressed`                                                                                                                                |
| The sample said ~14,200 games at ≥1,000 reviews; the real scan found 8,193 | The sample shuffled with `list.sort(() => Math.random() - 0.5)`. That's a **biased** shuffle: items tend to stay near where they started. The list was in app-ID order, and low IDs are older, heavily reviewed games, so the "random" sample leaned popular | Use a Fisher–Yates shuffle (or sample random indexes). Then check estimates against real data: the threshold was corrected from 1,000 to 500       |
| Stopping the background scan didn't stop it: games kept appearing          | On Windows, killing the parent shell doesn't kill the `node` child processes it started                                                                                                                                                                      | Kill the `node` processes themselves (`Stop-Process` on the PIDs whose command line mentions `ingest`), then check none are left                   |
| A second nightly run still writes a few hundred tag rows                   | Not a bug: Steam's tag weights change as players tag games (33 games in a few minutes)                                                                                                                                                                       | Confirmed with a no-write comparison; identical data writes nothing                                                                                |

## Interview talking points

- "Before building the pipeline I spiked every Steam endpoint. One undocumented endpoint returned everything for 250 games per call, which turned a planned 45,000-request, multi-hour job into about a thousand requests. I recorded it as an ADR that supersedes the original plan."
- "The pipeline is idempotent: upserts use `ON CONFLICT ... DO UPDATE ... WHERE (old row) IS DISTINCT FROM (new row)`, and tags are diffed in memory, so a second run writes nothing and `updated_at` stays meaningful."
- "It's resumable: the full scan checkpoints a cursor after every batch. I tested that by hard-killing it mid-run and restarting it."
- "Undocumented APIs get validated at the boundary with Zod, and the tests run against saved real responses. A format change fails loudly with the exact field path."
- "I chose the review threshold from data, and corrected it when the data disagreed. My first sample overestimated the catalog by about 70% because I'd shuffled with `sort(() => Math.random() - 0.5)`, which is biased. The real scan exposed it, so I lowered the threshold and documented why."
- "When a second run still wrote rows, I didn't hand-wave it. I proved it was genuine upstream change: Steam returned identical data on back-to-back fetches, and a no-write comparison showed only tag-weight updates."
- "The recommender's TF-IDF tag scores are computed in set-based SQL after each run, so the app never computes vectors at request time."
