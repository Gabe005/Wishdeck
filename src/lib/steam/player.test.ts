import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ownedGames from "@/lib/steam/__fixtures__/owned-games.json";
import ownedGamesHidden from "@/lib/steam/__fixtures__/owned-games-hidden.json";
import summaries from "@/lib/steam/__fixtures__/player-summaries.json";
import summariesFriendsOnly from "@/lib/steam/__fixtures__/player-summaries-friends-only.json";
import summariesUnknown from "@/lib/steam/__fixtures__/player-summaries-unknown-id.json";
import wishlistCount from "@/lib/steam/__fixtures__/wishlist-count.json";
import wishlistCountHidden from "@/lib/steam/__fixtures__/wishlist-count-hidden.json";
import wishlist from "@/lib/steam/__fixtures__/wishlist-documented-shape.json";
import { pacing } from "@/lib/steam/http";
import { fetchSteamSnapshot, safeAvatarUrl } from "@/lib/steam/player";

// Fixtures are real responses from the 2026-12-03 spike with personal fields replaced,
// except wishlist-documented-shape.json, written from Valve's docs (see docs/steam-api.md).

const STEAM_ID = "76561190000000042";
const KEY = "TESTKEY000";

const json = (body: unknown) =>
  new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json" } });

/** Answer each Steam endpoint with a fixture, by the method name in its path. */
function steam(answers: Record<string, unknown>) {
  return vi.fn<typeof fetch>(async (input) => {
    const method = Object.keys(answers).find((name) => String(input).includes(`/${name}/`));
    if (!method) throw new Error(`unexpected call: ${new URL(String(input)).pathname}`);
    return json(answers[method]);
  });
}

describe("fetchSteamSnapshot", () => {
  beforeEach(() => {
    pacing.minIntervalMs = 0;
    pacing.retryBaseMs = 1;
  });
  afterEach(() => vi.unstubAllGlobals());

  it("reads a fully public profile: library with playtime, then the wishlist", async () => {
    const fetchMock = steam({
      GetPlayerSummaries: summaries,
      GetOwnedGames: ownedGames,
      GetWishlistItemCount: { response: { count: 3 } },
      GetWishlist: wishlist,
    });
    vi.stubGlobal("fetch", fetchMock);

    const snapshot = await fetchSteamSnapshot(KEY, STEAM_ID);
    expect(snapshot).toMatchObject({
      steamId: STEAM_ID,
      personaName: "Test Collector",
      visibility: 3,
    });
    expect(snapshot.avatarUrl).toMatch(/^https:\/\/avatars\.steamstatic\.com\/.+_full\.jpg$/);
    expect(snapshot.library).toHaveLength(6);
    expect(snapshot.library![0]).toEqual({
      appid: 238960,
      playtimeMinutes: 191362,
      playtimeRecentMinutes: 7099,
      lastPlayedAt: null, // Steam leaves it out for other people's libraries
    });
    expect(snapshot.wishlist).toEqual([
      { appid: 1145360, priority: 1, addedAt: new Date(1764460800 * 1000) },
      { appid: 413150, priority: 2, addedAt: new Date(1733011200 * 1000) },
      { appid: 9999999, priority: 0, addedAt: new Date(1701388800 * 1000) },
    ]);
    // The key goes to keyed endpoints only; the wishlist endpoints don't need it.
    const urls = fetchMock.mock.calls.map(([url]) => String(url));
    expect(urls.filter((url) => url.includes(`key=${KEY}`))).toHaveLength(2);
    expect(urls.find((url) => url.includes("/GetWishlist/"))).not.toContain("key=");
  });

  it("stops after one call when the profile isn't public", async () => {
    const fetchMock = steam({ GetPlayerSummaries: summariesFriendsOnly });
    vi.stubGlobal("fetch", fetchMock);
    await expect(fetchSteamSnapshot(KEY, STEAM_ID)).resolves.toMatchObject({
      visibility: 2,
      library: null,
      wishlist: null,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("tells a hidden library and wishlist from empty ones", async () => {
    vi.stubGlobal(
      "fetch",
      steam({
        GetPlayerSummaries: summaries,
        GetOwnedGames: ownedGamesHidden,
        GetWishlistItemCount: wishlistCountHidden,
      }),
    );
    await expect(fetchSteamSnapshot(KEY, STEAM_ID)).resolves.toMatchObject({
      library: null,
      wishlist: null,
    });

    vi.stubGlobal(
      "fetch",
      steam({
        GetPlayerSummaries: summaries,
        GetOwnedGames: { response: { game_count: 0 } },
        GetWishlistItemCount: wishlistCount, // { count: 0 }: readable, and no list call needed
      }),
    );
    await expect(fetchSteamSnapshot(KEY, STEAM_ID)).resolves.toMatchObject({
      library: [],
      wishlist: [],
    });
  });

  it("fails clearly for an unknown account or a malformed ID", async () => {
    vi.stubGlobal("fetch", steam({ GetPlayerSummaries: summariesUnknown }));
    await expect(fetchSteamSnapshot(KEY, STEAM_ID)).rejects.toThrow(/no such Steam account/);
    await expect(fetchSteamSnapshot(KEY, "123")).rejects.toThrow(/not a SteamID64/);
  });

  it("fails loudly, without leaking the key, if Steam changes its format", async () => {
    vi.stubGlobal(
      "fetch",
      steam({ GetPlayerSummaries: { response: { players: [{ steamid: STEAM_ID }] } } }),
    );
    const error = await fetchSteamSnapshot(KEY, STEAM_ID).catch((e: Error) => e);
    expect(String(error)).toMatch(/GetPlayerSummaries: unexpected response shape/);
    expect(String(error)).not.toContain(KEY);
  });
});

describe("safeAvatarUrl", () => {
  it("keeps https avatars on Steam's CDN only", () => {
    expect(safeAvatarUrl("https://avatars.steamstatic.com/abc_full.jpg")).toBe(
      "https://avatars.steamstatic.com/abc_full.jpg",
    );
    expect(safeAvatarUrl("http://avatars.steamstatic.com/abc_full.jpg")).toBeNull();
    expect(safeAvatarUrl("https://evil.example/abc_full.jpg")).toBeNull();
    expect(safeAvatarUrl("https://steamstatic.com.evil.example/a.jpg")).toBeNull();
    expect(safeAvatarUrl("javascript:alert(1)")).toBeNull();
    expect(safeAvatarUrl(undefined)).toBeNull();
  });
});
