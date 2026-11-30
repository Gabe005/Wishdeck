# Steam data sources

All of Wishdeck's data about games and players comes from the sources below. Look here for any endpoint's details, limits and gotchas.

> **Status: written from research, before any code exists.** In Milestone 1 each endpoint gets called for real and its response checked against our Zod schema, and the **Verified** column is updated with a link to a saved sample response. Until then, treat these details (rate limits especially) as "believed true".

## At a glance

| Source                             | We use it for                                          | Needs our API key? | Needs a public profile? | Verified |
| ---------------------------------- | ------------------------------------------------------ | ------------------ | ----------------------- | -------- |
| Sign in through Steam (OpenID 2.0) | Knowing who the user is (SteamID64)                    | No                 | No                      | Not yet  |
| `ISteamUser/GetPlayerSummaries/v2` | Name, avatar, profile visibility                       | Yes                | Partly                  | Not yet  |
| `IPlayerService/GetOwnedGames/v1`  | Library + playtime                                     | Yes                | Yes ("Game details")    | Not yet  |
| `IWishlistService/GetWishlist/v1`  | Reading the user's Steam wishlist                      | No                 | Yes                     | Not yet  |
| Store `api/appdetails`             | Name, banner, price, summary, genres                   | No                 | n/a                     | Not yet  |
| Store `appreviews`                 | Review score summary                                   | No                 | n/a                     | Not yet  |
| SteamSpy API                       | User tags with vote counts; seed list of popular games | No                 | n/a                     | Not yet  |
| `steam://` links + store URLs      | Opening a game from a card                             | No                 | n/a                     | Not yet  |

## Where each card field comes from

| The card shows                             | Source                                   | Refreshed |
| ------------------------------------------ | ---------------------------------------- | --------- |
| Name                                       | appdetails `name`                        | Weekly    |
| Banner                                     | appdetails `header_image` (460×215)      | Weekly    |
| Review score                               | appreviews `query_summary`               | Weekly    |
| Price / discount                           | appdetails `price_overview`, `is_free`   | Daily     |
| Summary                                    | appdetails `short_description`           | Weekly    |
| Tags (for recommendations + the type line) | SteamSpy `tags`                          | Monthly   |
| Tap target                                 | `steam://store/<appid>` or the store URL | n/a       |

## What Steam doesn't let us do

- **Add a game to someone's wishlist.** There's no public API for it. Sign in through Steam only proves _who_ you are; it never lets an app act on your account. This is why we have our own want list and a handoff screen: see [ADR 0003](decisions/0003-wishlist-in-app-with-steam-handoff.md).
- **Read anything from a private profile.** We detect this and tell the user how to fix it.
- **Know the user's local price** unless we know their country. Version 1 uses US store prices (`cc=us`).

## Our API key

- Get one at <https://steamcommunity.com/dev/apikey>. You need a Steam account that has spent at least $5 ("limited" accounts can't get one).
- It goes in `.env.local` as `STEAM_API_KEY`, and in Vercel and GitHub Actions as an encrypted secret. Never commit it, and never send it to the browser.
- The Steam Web API terms (<https://steamcommunity.com/dev/apiterms>) allow up to **100,000 calls per day** per key. We'll use a tiny fraction of that, because only sign-in imports use the key.

---

## Endpoints in detail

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

### Store `api/appdetails`

`GET https://store.steampowered.com/api/appdetails?appids=<appid>&cc=us&l=english`

- Returns `{ "<appid>": { "success": true, "data": { ... } } }`.
- Fields we use: `type` ("game", "dlc", "demo", ...), `name`, `short_description`, `header_image`, `is_free`, `price_overview` (`currency`, `initial`, `final` in cents, `discount_percent`), `genres[]`, `categories[]` (Single-player, Online Co-op, ...), `release_date`, `required_age`, `content_descriptors`, `platforms`.
- **Gotchas:**
  - Valve doesn't document it. It's what the store itself uses, so it can change without warning, which is one more reason everything gets checked with Zod.
  - Multiple `appids` in one call **only works with `filters=price_overview`**. That's handy for the daily price refresh, but useless for full details.
  - It's rate-limited per IP address. Community reports put the limit at **about 200 requests per 5 minutes**, after which you get HTTP 429 or 403 for a while. The ingestion script stays well under this.
  - `price_overview` is missing for free and unreleased games.
  - `short_description` contains HTML entities (`&amp;`, `&quot;`), so decode them before display.
  - `success: false` means the app was removed or is region-locked; skip it.
  - Use `header_image` exactly as given: newer image URLs include a hash, so they can't be built from the appid.

### Store `appreviews`

`GET https://store.steampowered.com/appreviews/<appid>?json=1&language=all&purchase_type=all&num_per_page=0`

- We only need `query_summary`: `review_score` (0–9), `review_score_desc` ("Very Positive"), `total_positive`, `total_negative`, `total_reviews`.
- `num_per_page=0` should return just the summary, without review text. To be confirmed in M1.
- **Gotcha:** the store page filters reviews by your language by default, so our all-languages numbers can differ slightly from what the store shows. The _label_ ("Very Positive") is what users recognize.

### SteamSpy API

A third-party service (<https://steamspy.com/api.php>) that estimates Steam statistics.

- `?request=appdetails&appid=<appid>` returns, among other fields, `tags`: an object like `{ "Roguelike": 5120, "Deckbuilding": 3400, ... }` mapping each **user tag** to the number of players who voted for it. These tags are the heart of the recommender, and the store `appdetails` endpoint doesn't return them (it only has broad genres).
- `?request=all&page=<n>` returns 1,000 games per page, sorted by estimated owners. It's our **seed list** of which games to put in the catalog.
- **Limits** (from SteamSpy's own docs): about 1 request per second, and `request=all` once per 60 seconds.
- **Gotchas:** it's run by one person and can be slow or down, so ingestion must tolerate failures and keep the old tags. Its owner counts are estimates; we use them only to order the seed list, never to display.

### Spike: `IStoreBrowseService/GetItems`

The Steam store's own frontend uses `https://api.steampowered.com/IStoreBrowseService/GetItems/v1/`. It accepts a list of app IDs plus a `data_request` (basic info, tags, reviews, assets) and appears to return **many apps per call**, tags included. Tag IDs map to names through `IStoreService/GetTagList/v1`.

It isn't documented for third parties, so in M1 we test it. If it's reliable, it could replace SteamSpy for tags and cut the first catalog backfill from hours to minutes. The result gets written up here either way.

### Images

- The banner is `header_image` (460×215), which is our card art.
- Many games also have a portrait "library capsule" (600×900), useful for the binder, but not all do, so fall back to the banner.
- Images are served from Steam's CDN hosts (`*.steamstatic.com`). Next.js's `<Image>` must allow those hosts in its config; M1 lists the exact hosts we see.

### Opening a game from a card

- `steam://store/<appid>` opens the store page **inside the Steam app** on desktop.
- `https://store.steampowered.com/app/<appid>/` is the web fallback (on phones, the Steam mobile app may take over).
- A web page **can't reliably detect** whether Steam is installed. So: on desktop the first tap asks "Open in the Steam app or the browser?" and remembers the answer; on mobile it defaults to the browser. Both are changeable in settings.

---

## Being a good API citizen

- One shared rate limiter for each host (store, SteamSpy, Web API), set below the known limits, with exponential backoff after a 429.
- Cache aggressively: the catalog refresh schedule above means most data is fetched at most weekly.
- Send a plain, generic `User-Agent` that identifies the app (`Wishdeck/<version>`).

## Branding rules we follow

- Use Valve's official "Sign in through Steam" button images unchanged.
- Never use the Steam logo as part of our own logo, and never call the app "Steam anything".
- Include the disclaimer in the footer: _"Wishdeck is not affiliated with or endorsed by Valve Corporation. Steam and the Steam logo are trademarks and/or registered trademarks of Valve Corporation in the U.S. and/or other countries."_
