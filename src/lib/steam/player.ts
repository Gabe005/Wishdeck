import { SteamRequestError, steamGetJson } from "@/lib/steam/http";
import {
  ownedGamesSchema,
  playerSummariesSchema,
  wishlistCountSchema,
  wishlistSchema,
} from "@/lib/steam/schemas";
import { PUBLIC_PROFILE } from "@/lib/account/privacy";

/**
 * Reading one person's Steam data for the import (Milestone 3): profile, library with
 * playtime, wishlist. Network only: nothing here touches the database, so the import's
 * rules can be tested with recorded responses (src/lib/account/import.ts writes them).
 */

const API = "https://api.steampowered.com";

/** A person is waiting on the import screen: few retries, short timeouts. */
const INTERACTIVE = { maxAttempts: 2, timeoutMs: 8_000 };

export interface OwnedGame {
  appid: number;
  playtimeMinutes: number;
  playtimeRecentMinutes: number | null;
  lastPlayedAt: Date | null;
}

export interface SteamWishlistEntry {
  appid: number;
  priority: number | null;
  addedAt: Date | null;
}

export interface SteamSnapshot {
  steamId: string;
  personaName: string;
  avatarUrl: string | null;
  /** communityvisibilitystate: 3 = public. */
  visibility: number;
  /** Null when Steam hid it. */
  library: OwnedGame[] | null;
  wishlist: SteamWishlistEntry[] | null;
}

const fromUnix = (seconds: number | undefined) => (seconds ? new Date(seconds * 1000) : null);

/** Only https URLs on Steam's avatar host are kept: we render it in an <img>. */
export function safeAvatarUrl(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && /(^|\.)steamstatic\.com$/.test(parsed.hostname)
      ? parsed.href
      : null;
  } catch {
    return null;
  }
}

/**
 * Everything the import needs, in 1–4 calls. A non-public profile hides the rest, so it
 * stops after the first call. The wishlist count comes before the list, because only the
 * count can tell a hidden wishlist from an empty one (docs/steam-api.md).
 */
export async function fetchSteamSnapshot(apiKey: string, steamId: string): Promise<SteamSnapshot> {
  if (!/^7656119\d{10}$/.test(steamId)) throw new Error("fetchSteamSnapshot: not a SteamID64");
  const keyed = (path: string, params: Record<string, string>) =>
    `${API}/${path}?${new URLSearchParams({ key: apiKey, ...params })}`;

  const summaries = await steamGetJson(
    keyed("ISteamUser/GetPlayerSummaries/v2/", { steamids: steamId }),
    playerSummariesSchema,
    { label: "GetPlayerSummaries", ...INTERACTIVE },
  );
  const player = summaries.response.players.find((p) => p.steamid === steamId);
  if (!player) throw new SteamRequestError("GetPlayerSummaries: no such Steam account");

  const snapshot: SteamSnapshot = {
    steamId,
    personaName: player.personaname,
    avatarUrl: safeAvatarUrl(player.avatarfull),
    visibility: player.communityvisibilitystate,
    library: null,
    wishlist: null,
  };
  if (player.communityvisibilitystate !== PUBLIC_PROFILE) return snapshot;

  const owned = await steamGetJson(
    keyed("IPlayerService/GetOwnedGames/v1/", {
      steamid: steamId,
      include_played_free_games: "true",
    }),
    ownedGamesSchema,
    { label: "GetOwnedGames", ...INTERACTIVE },
  );
  const games = owned.response.games ?? (owned.response.game_count === 0 ? [] : null);
  snapshot.library =
    games?.map((game) => ({
      appid: game.appid,
      playtimeMinutes: game.playtime_forever,
      playtimeRecentMinutes: game.playtime_2weeks ?? null,
      lastPlayedAt: fromUnix(game.rtime_last_played),
    })) ?? null;

  const count = await steamGetJson(
    `${API}/IWishlistService/GetWishlistItemCount/v1/?steamid=${steamId}`,
    wishlistCountSchema,
    { label: "GetWishlistItemCount", ...INTERACTIVE },
  );
  if (count.response.count === undefined) return snapshot; // hidden
  if (count.response.count === 0) return { ...snapshot, wishlist: [] };

  const wishlist = await steamGetJson(
    `${API}/IWishlistService/GetWishlist/v1/?steamid=${steamId}`,
    wishlistSchema,
    { label: "GetWishlist", ...INTERACTIVE },
  );
  snapshot.wishlist = (wishlist.response.items ?? []).map((item) => ({
    appid: item.appid,
    priority: item.priority ?? null,
    addedAt: fromUnix(item.date_added),
  }));
  return snapshot;
}
