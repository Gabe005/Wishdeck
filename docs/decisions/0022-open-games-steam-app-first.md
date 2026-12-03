# 0022. Opening a game: the Steam app first, the store website as a fallback

- **Status:** Accepted
- **Date:** 2026-12-03

## Context

Your original idea: clicking a game "opens your Steam app or the Steam webpage". Both exist:

- `steam://store/<appid>` asks the Steam desktop app to show the store page.
- `https://store.steampowered.com/app/<appid>/` is the store website.

The catch: **a web page can't ask the browser whether a `steam://` link worked.** If Steam isn't installed, nothing happens. Chrome may show an "Open Steam?" prompt, and on iOS Safari shows an "invalid address" alert. Opening a game happens on the deck (tap a card or press Enter), on the card's back and in the binder.

## Options considered

**A. The website by default, with a setting for the app**

- ✅ Always works, on phones too, and in a signed-in browser you can wishlist right there.
- ❌ Desktop players who live in the Steam app must find and flip the setting once.

**B. The app first, the website as a fallback (chosen)**

- ✅ No setting. It does what your original idea described.
- ❌ The browser can't reliably tell whether the app opened, so sometimes both open, or a prompt appears.

**C. Always the website**

- ✅ Simplest and predictable.
- ❌ Drops the "opens your Steam app" part of the idea.

## Decision

Option B, in `openGame()` (`src/lib/steam/open.ts`):

1. **Touch-only devices** (phones and tablets: no fine pointer, or a mobile user agent) **go straight to the website.** They have no Steam desktop app, and iOS would show an error alert.
2. **On a desktop,** the page navigates to `steam://store/<appid>` and waits **900 ms**. If the Steam app answers, it takes focus and the page blurs or hides; then we're done.
3. If the page **still has focus**, we assume no app answered and **open the store website** in a new tab.
4. Browsers only let a page open a tab shortly after a click (Safari allows 1 second), which is why the wait is under a second. If the browser **blocks** the fallback tab anyway, a notice appears: "Steam didn't open. Open _game_ on the website ↗". It's a plain link, which always works because clicking it is a fresh click.

Every "Open in Steam" control is still a real link to the website (`href`), so middle-click, copy link and screen readers behave normally. Only a plain click runs `openGame()`.

## Consequences

- **The "both open" case:** in Chrome, the "Open Steam?" prompt may not take focus. If you take longer than 900 ms to answer it, the website opens too. Once you tick "Always allow", the app opens straight away and takes focus, and the website stays shut.
- Without Steam installed, a desktop click costs a 0.9-second pause before the website opens.
- The behavior can't be unit-tested end to end. The device rule (`triesSteamApp`) is tested; the focus detection was checked by hand.

## Revisit if

- Testers report double opens or confusing prompts: add the setting from option A ("Open games in: Steam app / Website").
- Valve's mobile app starts handling `steam://store` links.
