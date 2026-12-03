/**
 * Opening a game on Steam (ADR 0022): the Steam app first, the store website as a fallback.
 * Browser-only (it uses window), so call it from event handlers.
 *
 * Browsers can't tell a page whether a `steam://` link found the Steam app. The best signal
 * is that the app takes focus: the page blurs or hides. So we hand the link off, wait a
 * moment, and if the page still has focus we assume no app answered and open the store
 * website instead.
 */

export const storeUrl = (appid: number) => `https://store.steampowered.com/app/${appid}/`;
export const steamAppUrl = (appid: number) => `steam://store/${appid}`;

/**
 * How long to wait for the Steam app to take focus. Kept under a second: browsers only let
 * a page open a new tab shortly after a click (Safari allows 1 s), so a longer wait would
 * get the fallback tab blocked.
 */
export const FALLBACK_MS = 900;

export type OpenResult = "app" | "web" | "blocked";

/**
 * Whether to try the Steam app at all. Phones and tablets have no Steam desktop app, and on
 * iOS an unknown link shows an "invalid address" alert, so touch-only devices go straight
 * to the website.
 */
export function triesSteamApp(env: { finePointer: boolean; userAgent: string }): boolean {
  return env.finePointer && !/Android|iPhone|iPad|iPod|Mobile/i.test(env.userAgent);
}

function openWeb(appid: number): OpenResult {
  // Not "noopener": with it, window.open always returns null and a blocked pop-up can't be
  // told apart. Cutting the opener link by hand gives the same protection.
  const tab = window.open(storeUrl(appid), "_blank");
  if (!tab) return "blocked";
  tab.opener = null;
  return "web";
}

/** Open a game's store page: in the Steam app if it answers, else on the website. */
export function openGame(appid: number): Promise<OpenResult> {
  const tryApp = triesSteamApp({
    finePointer: window.matchMedia("(any-pointer: fine)").matches,
    userAgent: navigator.userAgent,
  });
  if (!tryApp) return Promise.resolve(openWeb(appid));

  return new Promise((resolve) => {
    let handedOff = false;
    const onLeave = () => {
      handedOff = true;
    };
    window.addEventListener("blur", onLeave);
    document.addEventListener("visibilitychange", onLeave);

    window.location.href = steamAppUrl(appid);

    window.setTimeout(() => {
      window.removeEventListener("blur", onLeave);
      document.removeEventListener("visibilitychange", onLeave);
      if (handedOff || !document.hasFocus()) return resolve("app");
      resolve(openWeb(appid));
    }, FALLBACK_MS);
  });
}
