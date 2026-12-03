# Steam data sources

All of Wishdeck's data about games and players comes from the sources below. Look here for any endpoint's details, limits and gotchas.

> **Status:** the catalog endpoints were **called for real on 2026-11-30** (the Milestone 1 spike), and what they actually returned is recorded below. The player endpoints (sign-in, library, wishlist) are still "from research" until Milestone 3 verifies them.

## At a glance

| Source                             | We use it for                                                                                      | Needs our API key?         | Verified (2026-11-30)                 |
| ---------------------------------- | -------------------------------------------------------------------------------------------------- | -------------------------- | ------------------------------------- |
| `IStoreService/GetAppList/v1`      | The list of every game's ID (the catalog's seed list)                                              | **Yes** (HTTP 403 without) | ✓ Works (202,904 games)               |
| `IStoreBrowseService/GetItems/v1`  | **Everything on a card**, plus tags and reviews, up to 250 games per call                          | No                         | ✓ Works                               |
| `IStoreService/GetTagList/v1`      | Tag ID → name (446 tags)                                                                           | No                         | ✓ Works                               |
| Store `api/appdetails`             | System requirements for the details sheet ([ADR 0016](decisions/0016-card-details-on-swipe-up.md)) | No                         | ✓ Works (one game per call)           |
| `ISteamNews/GetNewsForApp/v2`      | Latest patch date for the details sheet                                                            | No                         | ✓ Works                               |
| Store `appreviews`                 | Not used: review text is unavailable                                                               | No                         | ✗ 302 redirect to the store home page |
| SteamSpy API                       | Not used ([ADR 0014](decisions/0014-catalog-from-steam-getitems.md))                               | No                         | ✓ Works                               |
| `ISteamApps/GetAppList/v2`         | Not used                                                                                           | No                         | ✗ HTTP 404: retired                   |
| Sign in through Steam (OpenID 2.0) | Knowing who the user is (SteamID64)                                                                | No                         | Milestone 3                           |
| `ISteamUser/GetPlayerSummaries/v2` | Name, avatar, profile visibility                                                                   | Yes                        | Milestone 3                           |
| `IPlayerService/GetOwnedGames/v1`  | Library + playtime                                                                                 | Yes                        | Milestone 3                           |
| `IWishlistService/GetWishlist/v1`  | Reading the user's Steam wishlist                                                                  | No                         | Milestone 3                           |
| `steam://` links + store URLs      | Opening a game from a card                                                                         | No                         | Milestone 2                           |

## Where each card field comes from

Everything comes from one `GetItems` call ([details below](#istorebrowseservicegetitemsv1)):

| The card shows                  | `GetItems` field                                                                                         | Refreshed |
| ------------------------------- | -------------------------------------------------------------------------------------------------------- | --------- |
| Name                            | `name`                                                                                                   | Nightly   |
| Banner                          | `assets.header`, built into a full URL with `assets.asset_url_format`                                    | Nightly   |
| Review score                    | `reviews.summary_filtered` (`review_score_label`, `percent_positive`, `review_count`)                    | Nightly   |
| Price / discount                | `best_purchase_option` (`final_price_in_cents`, `original_price_in_cents`, `discount_pct`), or `is_free` | Nightly   |
| Summary                         | `basic_info.short_description`                                                                           | Nightly   |
| Tags (type line + recommender)  | `tags[]` as `{tagid, weight}`, named by `GetTagList`                                                     | Nightly   |
| Serial number (popularity rank) | Rank by `reviews.summary_filtered.review_count`                                                          | Nightly   |
| Tap target                      | `steam://store/<appid>` or the store URL                                                                 | n/a       |

At 200 games per call, refreshing the whole catalog every night takes under 100 calls.

## What Steam doesn't let us do

- **Add a game to someone's wishlist.** There's no public API for it. Sign in through Steam only proves _who_ you are; it never lets an app act on your account. This is why we have our own want list and a handoff screen: see [ADR 0003](decisions/0003-wishlist-in-app-with-steam-handoff.md).
- **Read anything from a private profile.** We detect this and tell the user how to fix it.
- **Know the user's local price** unless we know their country. Version 1 uses US store prices (`country_code: "US"`).

## Our API key

- Get one at <https://steamcommunity.com/dev/apikey>. You need a Steam account that has spent at least $5 ("limited" accounts can't get one). The "domain" field isn't checked; `localhost` is fine.
- It goes in `.env.local` as `STEAM_API_KEY`, and as an encrypted secret in Vercel and in GitHub Actions. Never commit it, and never send it to the browser.
- **From Milestone 1** the catalog needs it for `GetAppList`. From Milestone 3, the player imports need it too.
- The Steam Web API terms (<https://steamcommunity.com/dev/apiterms>) allow up to **100,000 calls per day** per key. A nightly catalog run uses a few hundred.

---

## Catalog endpoints

### `IStoreService/GetAppList/v1`

`GET https://api.steampowered.com/IStoreService/GetAppList/v1/?key=…&include_games=true&max_results=10000&last_appid=<n>&if_modified_since=<unix time>`

- Returns `response.apps[]` (`appid`, `name`, `last_modified`), plus `have_more_results` and `last_appid`. Pass `last_appid` back to get the next page.
- `include_games=true` limits the list to games (no DLC, soundtracks, videos).
- `if_modified_since` returns only apps changed since that time, which is what lets the nightly run skip everything that hasn't changed.

**Verified (2026-11-30):**

| Test                               | Result                                                                                                 |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------ |
| No key                             | HTTP 403                                                                                               |
| All games, pages of 10,000         | **202,904 games** in 21 pages, 190 s                                                                   |
| Pages of 50,000                    | Allowed, but about 5 MB each; one page **stalled for minutes**. We use 10,000 with a 60-second timeout |
| `if_modified_since` = 24 hours ago | 1,879 games                                                                                            |
| `if_modified_since` = 1 hour ago   | 123 games                                                                                              |

### `IStoreBrowseService/GetItems/v1`

The endpoint the Steam store's own pages use. It isn't documented for third parties, so every response is validated with Zod, and a test locks in its shape using saved real responses.

`GET https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=<url-encoded JSON>`

```json
{
  "ids": [{ "appid": 413150 }, { "appid": 1145360 }],
  "context": { "language": "english", "country_code": "US" },
  "data_request": {
    "include_basic_info": true,
    "include_assets": true,
    "include_release": true,
    "include_reviews": true,
    "include_tag_count": 20
  }
}
```

What came back for Stardew Valley (trimmed):

```json
{
  "appid": 413150,
  "name": "Stardew Valley",
  "type": 0,
  "visible": true,
  "tags": [{ "tagid": 87918, "weight": 859 }, { "tagid": 3964, "weight": 788 }, "...20 tags"],
  "reviews": {
    "summary_filtered": {
      "review_count": 908405,
      "percent_positive": 98,
      "review_score": 9,
      "review_score_label": "Overwhelmingly Positive"
    }
  },
  "best_purchase_option": {
    "final_price_in_cents": "1499",
    "formatted_final_price": "$14.99",
    "...": "..."
  },
  "basic_info": { "short_description": "You've inherited your grandfather's old farm plot..." },
  "assets": {
    "asset_url_format": "steam/apps/413150/${FILENAME}?t=1786554168",
    "header": "header.jpg",
    "library_capsule": "library_600x900.jpg"
  },
  "release": { "steam_release_date": 1456509578 }
}
```

Tags 87918 and 3964 are "Farming Sim" and "Pixel Graphics" in `GetTagList`. Stardew Valley has no `content_descriptorids` field at all.

**Verified behavior:**

| Test      | Result                                                             |
| --------- | ------------------------------------------------------------------ |
| 5 games   | ✓ 0.3 s                                                            |
| 100 games | ✓ all 100 returned, each with ≥5 tags and a review summary (3.0 s) |
| 250 games | ✓ all 250 returned (1.1 s, 693 KB)                                 |
| 500 games | ✗ HTTP 400: the request URL (14.4 KB) is too long                  |

**Gotchas:**

- **We use batches of 200**, which leaves headroom under the 250 that worked.
- **Prices are strings:** `"final_price_in_cents": "1499"`. Our schema converts them to numbers.
- **Free games** have `is_free: true` and no `best_purchase_option` at all.
- **`type: 0` means "game".**
- **Image URLs** are built like this: `https://shared.akamai.steamstatic.com/store_item_assets/` + `asset_url_format` with `${FILENAME}` replaced by the file name (`header`, `library_capsule`, ...). Some file names include a hash folder (Portal 2: `faffc0f.../header.jpg`), so never assume `header.jpg`. For Stardew Valley the built URL matched `appdetails`' `header_image` exactly.
- **`content_descriptorids`** is the basis of the adult-content filter. It's **missing entirely** when a game has none (Stardew Valley), so the schema treats it as optional. Counter-Strike 2 and Elden Ring both returned `[2, 5]` (violence/gore, general mature content). The filter excludes adult-only sexual content; the exact IDs get confirmed against real adult-only listings in the M1 build.
- **Descriptions can contain `\r\n`** (Elden Ring's does). Normalize whitespace before display.

### `IStoreService/GetTagList/v1`

`GET https://api.steampowered.com/IStoreService/GetTagList/v1/?language=english`

- Returns `response.tags[]` as `{ tagid, name }`: 446 tags on 2026-11-30, e.g. `9 = Strategy`, `19 = Action`. No key needed. Refreshed weekly.

### Store `api/appdetails` (fallback only)

`GET https://store.steampowered.com/api/appdetails?appids=<appid>&cc=us&l=english`

- One game per call. Asking for several returned **HTTP 400** in the spike. With `filters=price_overview` several IDs work, but a free game comes back as `{"success":true,"data":[]}` (an empty array, not an object).
- `header_image` came from `shared.akamai.steamstatic.com`, with a `?t=` version parameter.
- Kept as a documented fallback in case `GetItems` changes. It isn't used in normal runs.

### Store `appreviews` (not used)

`https://store.steampowered.com/appreviews/<appid>?json=1&...` no longer serves review data. Rechecked on 2026-11-30 without following redirects: it answers **HTTP 302 → `https://store.steampowered.com/`** for every parameter combination tried (`cursor=*`, `filter=all`, `language=english`, `num_per_page`), and with a browser User-Agent too. Followed, that redirect produces the ~1 MB HTML page we first saw in the spike. Many tutorials still use it.

- The review **summary** (label, % positive, count) comes from `GetItems` instead.
- Review **text** has no official replacement, so the details sheet links to the game's reviews on Steam ([ADR 0016](decisions/0016-card-details-on-swipe-up.md)).

### `ISteamNews/GetNewsForApp/v2`

`GET https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?appid=<appid>&count=5&tags=patchnotes&maxlength=1`

- Returns `appnews.newsitems[]` with `title`, `date` (a Unix timestamp), `feedlabel` and `tags`. No key needed.
- `tags=patchnotes` keeps only posts the developer tagged as patch notes. Stardew Valley's newest was "Stardew Valley 1.6.15 Patch now available" (2024-12-20).
- **Without that filter, news is noisy:** Hades' newest post was a merchandise announcement. "Last updated" therefore uses patch notes only.
- `maxlength=1` trims each post's body, since we only need the date and title.

### SteamSpy (not used)

`https://steamspy.com/api.php` worked (`request=appdetails` gave 20 tags with vote counts, and `request=all&page=0` gave 1,000 games). We don't depend on it, because `GetItems` + `GetAppList` cover the same data from Steam itself. See [ADR 0014](decisions/0014-catalog-from-steam-getitems.md).

---

## Player endpoints (verified in Milestone 3)

### Sign in through Steam (OpenID 2.0)

Steam uses **OpenID 2.0**, an older standard than the OAuth used by "Sign in with Google". The difference matters: OpenID gives us an _identity_ and **no permissions at all**.

1. Redirect the user to `https://steamcommunity.com/openid/login` with:
   `openid.ns=http://specs.openid.net/auth/2.0`, `openid.mode=checkid_setup`,
   `openid.return_to=<our callback URL>`, `openid.realm=<our origin>`,
   and `openid.identity` + `openid.claimed_id` both set to `http://specs.openid.net/auth/2.0/identifier_select`.
2. The user logs in on Steam's own page, and Steam redirects back to our callback with signed `openid.*` parameters.
3. `openid.claimed_id` looks like `https://steamcommunity.com/openid/id/7656119XXXXXXXXXX`; the 17-digit number is the **SteamID64**.
4. **Verify before trusting it.** POST every parameter back to Steam with `openid.mode=check_authentication`, and accept the login only if Steam answers `is_valid:true`. Also check that `openid.return_to` is our URL and that the claimed ID matches the pattern above.

### `ISteamUser/GetPlayerSummaries/v2`

`GET https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v2/?key=…&steamids=<id>`

- Returns `response.players[]` with `personaname`, `avatarfull`, `profileurl`, and `communityvisibilitystate` (1 = private, 3 = public).
- `loccountrycode` appears only if the user made their location public. It could pick their store region later.

### `IPlayerService/GetOwnedGames/v1`

`GET https://api.steampowered.com/IPlayerService/GetOwnedGames/v1/?key=…&steamid=<id>&include_appinfo=true&include_played_free_games=true`

- Returns `response.game_count` and `response.games[]` with `appid`, `name`, `playtime_forever` (in **minutes**), `playtime_2weeks` (only if played recently) and `rtime_last_played` (a Unix timestamp).
- **Gotcha:** if the user's "Game details" privacy setting isn't public, this returns `{"response":{}}`, an empty result _with no error_. Treat "no games" as "possibly private" and cross-check `communityvisibilitystate`.

### `IWishlistService/GetWishlist/v1`

`GET https://api.steampowered.com/IWishlistService/GetWishlist/v1/?steamid=<id>`

- Returns `response.items[]` with `appid`, `priority` and `date_added`. Works for public wishlists only.
- **Gotcha:** older tutorials use `store.steampowered.com/wishlist/profiles/<id>/wishlistdata/`. Steam retired that endpoint in late 2024, so ignore any guide that uses it.

---

## Images

- The banner (`header`) is our card art; the portrait `library_capsule` (600×900) suits the binder. Not every game has one, so fall back to the banner.
- Images come from `shared.akamai.steamstatic.com` (confirmed in the spike). Next.js's `<Image>` must allow that host in `next.config.ts`.

## Opening a game from a card

- `steam://store/<appid>` opens the store page **inside the Steam app** on desktop.
- `https://store.steampowered.com/app/<appid>/` is the web fallback (on phones, the Steam mobile app may take over).
- A web page **can't reliably detect** whether Steam is installed. So: on desktop the first tap asks "Open in the Steam app or the browser?" and remembers the answer; on mobile it defaults to the browser. Both are changeable in settings.

## Being a good API citizen

- Requests go out one at a time, with a pause between calls and exponential backoff after HTTP 429 or 5xx.
- Nightly runs only fetch what changed (`if_modified_since`), plus one batched refresh of prices and reviews for the catalog.
- Every request sends a plain `User-Agent` identifying the app (`Wishdeck/<version>`).

## Branding rules we follow

- Use Valve's official "Sign in through Steam" button images unchanged.
- Never use the Steam logo as part of our own logo, and never call the app "Steam anything".
- Include the disclaimer in the footer: _"Wishdeck is not affiliated with or endorsed by Valve Corporation. Steam and the Steam logo are trademarks and/or registered trademarks of Valve Corporation in the U.S. and/or other countries."_
