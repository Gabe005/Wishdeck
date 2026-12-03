# 0016. Swipe up for details: specs, makers, patch date and a link to reviews

- **Status:** Accepted. The bottom sheet is superseded by the card's back in [0020](0020-game-feel-playmat-physics-sound-progression.md); the content is unchanged.
- **Date:** 2026-11-30

## Context

While reviewing the card design, you asked for more detail before deciding on a game: **swipe up** to see the recommended specs, publisher and developer, top reviews, and the release year / last update. A spike on 2026-11-30 checked what Steam can provide:

| Wanted               | Source                                                  | Spike result                                                                                                             |
| -------------------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Publisher, developer | `GetItems` `basic_info` (already in the nightly ingest) | ✓ `[{ name: "ConcernedApe" }]`                                                                                           |
| Release year         | Catalog (`released_at`)                                 | ✓ already stored                                                                                                         |
| Recommended specs    | Store `appdetails` `pc_requirements` (HTML)             | ✓ but some games list only minimum specs (Stardew Valley); rate-limited (~200 calls / 5 min)                             |
| Last update          | `ISteamNews/GetNewsForApp` items tagged `patchnotes`    | ✓ (Stardew Valley: patch 1.6.15 on 2024-12-20). Untagged news is noise: Hades' newest post is a merchandise announcement |
| Top reviews          | Store `appreviews?json=1`                               | ✗ **HTTP 302 redirect to the store home page**, for any parameters or User-Agent                                         |

## Options considered

**Where the details come from**

- **A. Nightly + on demand, cached (chosen).** Publisher/developer come from the nightly `GetItems` call (no extra requests). Specs and the patch date are fetched the first time anyone opens a game's details, then cached in the database (specs for 30 days, the patch date for 1 day). The deck prefetches the next card's details.
- B. Everything nightly: about 25k extra calls per refresh; at the store's rate limit that's ~10 hours, so it isn't feasible nightly.
- C. On demand without a cache: slow every time, and a few active users would hit Steam's limits.

**Reviews**

- **A. Rating summary + "Read reviews on Steam" link (chosen).** Reliable and within Steam's rules.
- B. Scrape review text from Steam Community HTML: fragile, a terms-of-use grey area.
- C. Leave reviews out.

**"Last updated"**

- **A. Latest post tagged as patch notes (chosen).** It answers "is this game still maintained?" Games that never tag patch notes show the release year only.
- B. Latest news post of any kind: misleading (merchandise announcements, livestreams).
- C. Release year only.

## Decision

- **Gestures:** left = pass, right = want, **up = details**, tap = open in Steam. Each has a button and a keyboard key, so nothing depends on gestures alone.
- **Data:** add `developers` and `publishers` to `games` (ingested nightly). A new `game_details` table caches specs (parsed from Steam's HTML into label/value rows) and the latest patch date, each with its own fetch time. They're served by `GET /api/games/[appid]/details`.
- **Reviews:** the details sheet shows the rating, % positive and review count, plus a link to the game's reviews on Steam.

## Consequences

- The first person to open a game nobody has opened before triggers two Steam calls (about half a second). Prefetching hides this for the next card.
- Requirement HTML varies by game. The parser keeps unknown lines as plain text rather than dropping them.
- If Steam restores a reviews API, option B for reviews becomes cheap. That would be a new ADR.

## Revisit if

- Steam offers review text through an official API again.
- Details traffic grows enough that per-game requests approach Steam's limits. Then pre-warm the cache for the most popular games nightly.
