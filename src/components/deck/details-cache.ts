import type { GameDetails } from "@/lib/details/details";

/**
 * Details requests, shared across the deck: prefetching the top cards and opening the sheet
 * use the same promise, so each game's details are requested at most once per visit.
 */
const cache = new Map<number, Promise<GameDetails>>();

export function loadDetails(appid: number): Promise<GameDetails> {
  let pending = cache.get(appid);
  if (!pending) {
    pending = fetch(`/api/games/${appid}/details`).then(async (response) => {
      if (!response.ok) throw new Error(`Details for ${appid}: HTTP ${response.status}`);
      return (await response.json()) as GameDetails;
    });
    // Don't cache failures: let the next attempt try again.
    pending.catch(() => cache.delete(appid));
    cache.set(appid, pending);
  }
  return pending;
}
