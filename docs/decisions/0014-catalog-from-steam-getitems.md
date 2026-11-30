# 0014. Build the catalog from Steam's app list + `GetItems`, without SteamSpy

- **Status:** Accepted
- **Date:** 2026-11-30
- **Supersedes:** the seed list, pipeline, schedule and first-backfill parts of [0005](0005-catalog-prebuilt-ingestion.md). The decision to pre-build the catalog in our own database stands.

## Context

ADR 0005 planned three calls per game (store `appdetails`, store `appreviews`, SteamSpy), plus SteamSpy's popularity pages as the seed list. It expected the first backfill to take hours, run locally. Milestone 1 began with a spike that called every candidate source for real ([steam-api.md](../steam-api.md)):

| Source                         | Spike result                                                                                                                                          |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `IStoreBrowseService/GetItems` | Name, tags (with weights), review summary, price, description, art and content descriptors for **up to 250 games per call** (500 fails: URL too long) |
| `IStoreService/GetTagList`     | All 446 tag names, no key                                                                                                                             |
| `IStoreService/GetAppList`     | Every app ID, but needs our API key                                                                                                                   |
| Store `appdetails`             | One game per call; a full-data batch returns HTTP 400                                                                                                 |
| Store `appreviews`             | Returned the HTML store page, not JSON                                                                                                                |
| SteamSpy                       | Works; 1,000 IDs per page, at most one page per minute                                                                                                |
| `ISteamApps/GetAppList/v2`     | HTTP 404: retired                                                                                                                                     |

## Options considered

**A. Steam only: `GetAppList` for IDs + `GetItems` for everything else (chosen)**

- Pros: one official source and no third party; new releases are included; nightly runs fetch only apps changed since the last run (`if_modified_since`); review counts give the card's popularity rank.
- Cons: needs the Steam API key from Milestone 1 instead of Milestone 3; the first run scans the whole store (100k+ apps, roughly 15–25 minutes).

**B. SteamSpy for IDs + `GetItems`**

- Pros: no key needed; the most popular games come first.
- Cons: depends on a third-party service run by one person; one page per minute; new releases appear late.

**C. The original plan: three calls per game**

- Pros: the endpoints many tutorials use.
- Cons: about 45,000 calls and hours of runtime for 15k games; `appreviews` didn't even return JSON.

## Decision

Option A.

1. **IDs:** `IStoreService/GetAppList` with `include_games=true`, paginated. Nightly runs pass `if_modified_since` = the last successful run.
2. **Details:** `GetItems` in batches of **200** (headroom under the 250 that worked), with US prices and English text.
3. **Tag names:** `GetTagList`, refreshed weekly.
4. **What gets in:** `type = 0` (game), visible, not adult-only, and at least N reviews. N is tuned during the build so the catalog lands at about 10–20k games.
5. **Popularity rank** (the card's serial number): order by review count.
6. **Schedule:** one nightly GitHub Actions job: changed apps, then one batched refresh of prices and reviews across the catalog (under 100 calls). The first full scan also fits comfortably inside a GitHub Actions job, so no local-only backfill.
7. **Fallback:** store `appdetails` stays documented for single games, in case `GetItems` changes.

## Consequences

- `STEAM_API_KEY` is needed now: in `.env.local`, and as a GitHub Actions secret for the nightly job.
- `GetItems` isn't documented for third parties. Every response is validated with Zod, and saved real responses act as test fixtures, so a change in its shape fails loudly instead of quietly corrupting data.
- Fewer moving parts than ADR 0005 planned: one host, one rate limiter, and no SteamSpy failure handling.
- Fresher data: prices and reviews refresh nightly instead of daily/weekly/monthly.

## Revisit if

- `GetItems` changes shape, becomes rate-limited, or disappears. Fall back to `appdetails` for details, and find another tag source.
- Valve publishes an official batch details API.
