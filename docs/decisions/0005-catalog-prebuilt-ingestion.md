# 0005. Pre-build the game catalog in our own database

- **Status:** Accepted. The seed list, pipeline, schedule and backfill parts are superseded by [0014](0014-catalog-from-steam-getitems.md).
- **Date:** 2026-11-30

## Context

Each card needs a name, banner, price, review summary, a short description and (for the recommender) user tags. That data comes from three different sources (store `appdetails`, store `appreviews`, SteamSpy), and the store endpoints are rate-limited to roughly 200 requests per 5 minutes ([steam-api.md](../steam-api.md)). A recommender can only rank games it knows about.

## Options considered

**A. A pre-built catalog in Postgres, kept fresh by a scheduled job (chosen)**

- Pros: cards load instantly from our own DB; the recommender can score the whole catalog; Steam's limits are hit only by a slow background job, never by users.
- Cons: an ingestion pipeline to build and maintain; prices can be up to a day out of date.

**B. Fetch from Steam on demand, with a cache**

- Pros: always fresh; no pipeline.
- Cons: slow first loads; rate-limit errors as soon as a few people use it; the recommender can only rank games that happen to be cached, so recommendations are weak.

**C. Start from a public dataset, refreshed live**

- Pros: a big pool on day one.
- Cons: unclear licensing and age; new releases missing; a schema we don't control.

## Decision

Option A.

- **Scope:** only `type = "game"`, with a minimum review count tuned in M1 so the catalog lands at about 10–20k games. That covers nearly everything anyone has heard of while staying small. Adult-only content is filtered out by default.
- **Seed list:** SteamSpy's `request=all` pages (sorted by estimated owners), plus any game a signed-in user owns or wishlists, so their library always has data.
- **Pipeline:** for each game, fetch details, reviews and tags, validate each response with Zod, and upsert. Every source has its own `*_at` timestamp, and each run processes the **stalest first**, so a run can stop anywhere and the next one carries on.
- **Schedule:** prices daily (batched, using `filters=price_overview`), reviews weekly, tags monthly, and new games from the seed list nightly.
- **First backfill:** run locally once, which may take several hours at a polite request rate. GitHub Actions jobs are capped at 6 hours, so the nightly job only ever does incremental work.
- **Spike first:** M1 starts by testing `IStoreBrowseService/GetItems`, which may batch tags and reviews for many games per call. If it works, the backfill shrinks from hours to minutes, and SteamSpy becomes a fallback.

## Consequences

- The cards show "Prices update daily", and the store page is always the source of truth.
- Prices are US store prices (`cc=us`) in v1.
- The pipeline is a real piece of data engineering (rate limiting, retries, resumable runs, idempotent writes), and a strong interview topic in its own right.

## Revisit if

- Users outside the US want local prices: fetch prices per region and pick one using the profile's country.
- The catalog needs to cover niche games with very few reviews: lower the threshold and accept a longer backfill.
