import { z } from "zod";

/**
 * The shapes of Steam's responses, written from real responses (see __fixtures__/ and
 * docs/steam-api.md). Fields we don't use are ignored; fields Steam sometimes omits are
 * optional.
 */

// Steam sends prices in cents as strings ("1499"). Coerce them to numbers.
const cents = z.coerce.number().int().nonnegative();

/** One item from IStoreBrowseService/GetItems. */
export const storeItemSchema = z.object({
  /** The ID we asked for. Present even when the app doesn't exist. */
  id: z.number().int(),
  /** 0 when the app doesn't exist. */
  appid: z.number().int(),
  /** 1 = found. Unknown IDs came back as 15. */
  success: z.number().int(),
  visible: z.boolean().optional(),
  name: z.string().optional(),
  /** 0 = game. */
  type: z.number().int().optional(),
  is_free: z.boolean().optional(),
  tags: z.array(z.object({ tagid: z.number().int(), weight: z.number() })).optional(),
  /** Missing entirely when a game has none. */
  content_descriptorids: z.array(z.number().int()).optional(),
  reviews: z
    .object({
      summary_filtered: z
        .object({
          review_count: z.number().int().nonnegative(),
          percent_positive: z.number().int(),
          review_score: z.number().int(),
          review_score_label: z.string(),
        })
        .optional(),
    })
    .optional(),
  basic_info: z
    .object({
      short_description: z.string().optional(),
      developers: z.array(z.object({ name: z.string() })).optional(),
      publishers: z.array(z.object({ name: z.string() })).optional(),
    })
    .optional(),
  assets: z
    .object({
      /** e.g. "steam/apps/413150/${FILENAME}?t=1786554168" */
      asset_url_format: z.string(),
      header: z.string().optional(),
      library_capsule: z.string().optional(),
    })
    .optional(),
  release: z.object({ steam_release_date: z.number().int().optional() }).optional(),
  /** Missing for free games. */
  best_purchase_option: z
    .object({
      final_price_in_cents: cents,
      original_price_in_cents: cents.optional(),
      discount_pct: z.number().int().optional(),
    })
    .optional(),
});
export type StoreItem = z.infer<typeof storeItemSchema>;

/**
 * The GetItems envelope. Items are validated one by one in client.ts, so a single odd item
 * doesn't throw away the other 199 in its batch.
 */
export const getItemsResponseSchema = z.object({
  response: z.object({ store_items: z.array(z.unknown()).default([]) }),
});

/**
 * Store appdetails, reduced to what the card's back needs. `pc_requirements` is an object
 * of HTML strings, or an empty array when a game lists none.
 */
export const appDetailsResponseSchema = z.record(
  z.string(),
  z.object({
    success: z.boolean(),
    data: z
      .object({
        pc_requirements: z
          .union([
            z.object({ minimum: z.string().optional(), recommended: z.string().optional() }),
            z.array(z.unknown()),
          ])
          .optional(),
        screenshots: z
          .array(z.object({ path_thumbnail: z.string(), path_full: z.string() }))
          .optional(),
        // Trailers come only as streaming manifests now (HLS/DASH); there's no plain MP4.
        movies: z
          .array(
            z.object({
              name: z.string(),
              thumbnail: z.string().optional(),
              hls_h264: z.string().optional(),
              highlight: z.boolean().optional(),
            }),
          )
          .optional(),
      })
      .optional(),
  }),
);
export type AppDetailsData = NonNullable<z.infer<typeof appDetailsResponseSchema>[string]["data"]>;

/** ISteamNews/GetNewsForApp. */
export const newsResponseSchema = z.object({
  appnews: z
    .object({
      newsitems: z
        .array(
          z.object({
            title: z.string(),
            url: z.string().optional(),
            /** Unix time, in seconds. */
            date: z.number().int(),
            tags: z.array(z.string()).optional(),
          }),
        )
        .default([]),
    })
    .optional(),
});

/** IStoreService/GetTagList: tag ID -> English name. */
export const tagListResponseSchema = z.object({
  response: z.object({
    tags: z.array(z.object({ tagid: z.number().int(), name: z.string() })),
  }),
});
export type SteamTag = z.infer<typeof tagListResponseSchema>["response"]["tags"][number];

/** IStoreService/GetAppList: one page of app IDs. */
export const appListResponseSchema = z.object({
  response: z.object({
    apps: z
      .array(
        z.object({
          appid: z.number().int(),
          name: z.string().optional(),
          last_modified: z.number().int().optional(),
        }),
      )
      .default([]),
    have_more_results: z.boolean().optional(),
    last_appid: z.number().int().optional(),
  }),
});
export type AppListEntry = z.infer<typeof appListResponseSchema>["response"]["apps"][number];

// ── Player endpoints (Milestone 3) ───────────────────────────────────────────────────
// Written from the 2026-12-03 spike (docs/steam-api.md#player-endpoints-milestone-3).

/** ISteamUser/GetPlayerSummaries. An unknown ID gives `players: []`, not an error. */
export const playerSummariesSchema = z.object({
  response: z.object({
    players: z
      .array(
        z.object({
          steamid: z.string(),
          /** 3 = public. 2 (friends only) and 1 (private) hide the library too. */
          communityvisibilitystate: z.number().int(),
          personaname: z.string(),
          avatarfull: z.string().optional(),
        }),
      )
      .default([]),
  }),
});

/**
 * IPlayerService/GetOwnedGames. A hidden library is `{"response":{}}` (no `games` key),
 * even on a public profile; an empty one has `game_count: 0`.
 */
export const ownedGamesSchema = z.object({
  response: z.object({
    game_count: z.number().int().nonnegative().optional(),
    games: z
      .array(
        z.object({
          appid: z.number().int().positive(),
          /** Minutes. */
          playtime_forever: z.number().int().nonnegative(),
          /** Minutes in the last two weeks; only on recently played games. */
          playtime_2weeks: z.number().int().nonnegative().optional(),
          /** Unix time. Missing when reading someone else's library. */
          rtime_last_played: z.number().int().nonnegative().optional(),
        }),
      )
      .optional(),
  }),
});

/** IWishlistService/GetWishlistItemCount: `{}` when hidden, `{ count }` when readable. */
export const wishlistCountSchema = z.object({
  response: z.object({ count: z.number().int().nonnegative().optional() }),
});

/** IWishlistService/GetWishlist. `{}` for an empty AND a hidden wishlist: ask the count first. */
export const wishlistSchema = z.object({
  response: z.object({
    items: z
      .array(
        z.object({
          appid: z.number().int().positive(),
          priority: z.number().int().optional(),
          /** Unix time. */
          date_added: z.number().int().nonnegative().optional(),
        }),
      )
      .optional(),
  }),
});
