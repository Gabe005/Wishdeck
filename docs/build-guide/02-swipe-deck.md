# 02. The swipe deck

> Milestone 2 · [Roadmap](../roadmap.md#m2-the-swipe-deck-guest-mode) · [Design system](../design.md) · Decisions: [0009](../decisions/0009-visual-direction-collectible-card.md), [0015](../decisions/0015-steam-art-from-steam-cdn.md)–[0024](../decisions/0024-browser-tests-playwright-axe.md)

## Goal

At the end of this chapter, anyone who opens Wishdeck can play with it right away, with no account:

1. **Pick 3 games you love.** Their tags seed your first deck.
2. **Swipe a deck of collectible cards** on a felt playmat: right to want, left to pass, up to flip a card over and read its back. Touch, mouse and keyboard all work, and so does reduced motion.
3. **Collect.** Swipes earn XP, levels and achievements. Wanted games go into a **9-pocket binder**.
4. **Hand games to Steam.** Each binder card has a "Wishlist ↗" button that opens the game in the Steam app, or on the store website.

Everything you do is saved to a **guest account**, made the first time you pick, skip or swipe, and kept for a year by a cookie.

## Concepts you need

**Server and Client Components.** In the Next.js App Router, components run on the server by default. They can read the database directly and send only HTML to the browser. A file that starts with `"use client"` also runs in the browser, where it can use state, effects and gestures. Wishdeck's pages are server components that fetch the data (`src/app/page.tsx`, `src/app/binder/page.tsx`). They hand it to one client component that does the interacting (`Deck`, `Binder`, `StarterPicks`).

**One rule that follows:** a client component must never import a module that imports the database, or the bundler tries to ship `pg` to the browser and the build fails. That's why the pure parts live in their own files: `src/lib/binder/sorting.ts` next to the server-only `binder.ts`, and `src/lib/onboarding/rules.ts` next to `starter.ts`.

**Streaming with Suspense.** The page's frame is prerendered at build time. The cards depend on who's visiting, so they sit inside `<Suspense>` and start with `await connection()`, which tells Next.js "this part is per request". The browser gets the frame at once ("Shuffling the deck…"), and the cards stream in after.

**Server Actions.** A function in a `"use server"` file (`src/app/actions.ts`) can be called from the browser as if it were local: `await swipeAction({ appid, direction })`. Next.js turns each call into a POST request. Anyone can send that request, so **every action validates its input with Zod** before touching anything.

**Guest sessions.** Your first pick, skip or swipe creates a user and a session (`src/lib/session/`):

- the token is 32 random bytes; the **database stores only its SHA-256 hash**, so a leaked sessions table can't be used to log in;
- the cookie is `HttpOnly` (page scripts can't read it), `Secure` in production, and `SameSite=Lax` (not sent on cross-site posts, which blocks request forgery).

**Optimistic UI.** When you swipe, the card leaves at once and the save happens in the background. Swiping never waits on the network. The cost: something that reads from the server right after (the binder page) must wait for pending saves, or it can miss them. See "What can go wrong".

**Springs, not durations.** Every movement is a spring from Motion (`motion/react`) with a stiffness, a damping and a mass. A spring starts from the card's current speed, so a flick carries into the throw, and nothing moves at a fixed, robotic pace. The values are in [design.md](../design.md#motion).

**Motion values.** While you drag, the card's position is a `MotionValue`, not React state. It updates 60 or more times a second without re-rendering anything. Everything derived from it (the tilt, the WANT/PASS stamp's opacity, the buttons swelling) is a `useTransform` of it.

**Reduced motion, done carefully.** Turning animation off entirely would break the deck, because the card has to follow your finger. The rule ([0020](../decisions/0020-game-feel-playmat-physics-sound-progression.md)): motion **you cause** always runs; motion that **plays by itself** (throws, flips, deals, sparkles) follows the system setting, which the ✦ button overrides for Wishdeck alone.

**Container query units.** Inside a card, sizes are in `cqi`: 1% of the card's own width. One component then works at 74px in a binder pocket and 340px on the deck. One catch: `cqi` on the container element _itself_ refers to the next container _out_, not to itself.

**Taste as a dot product.** Each game already has TF-IDF tag scores from Milestone 1. Your 3 picks' scores, added tag by tag, are your taste vector. A game's match is the dot product: for each tag it shares with you, multiply the two scores, then add them up. Rare, specific tags weigh more than common ones, because TF-IDF already weights them that way ([0023](../decisions/0023-onboarding-three-games-you-love.md)).

**Synthesized sound.** The nine sounds are made with the Web Audio API (oscillators, noise, filters, envelopes), not audio files. Nothing to download or license, and each sound can vary slightly every time ([0020](../decisions/0020-game-feel-playmat-physics-sound-progression.md)).

**Accessibility as a test, not a hope.** axe is a rule engine for WCAG, the web accessibility guidelines. Running it in a real browser (Playwright) catches what reading code misses: real colors, what's focusable, what a screen reader is told ([0024](../decisions/0024-browser-tests-playwright-axe.md)).

## Steps

The milestone was built in four commits plus this one. Each step names its decision record.

### 1. The card, and the design page

- **Tokens and typefaces** in `src/app/globals.css` and `src/app/fonts.ts`. Three type pairings were compared side by side on `/design`, and "Poster" won.
- **`GameCard`** (`src/components/card/`), in every rarity tier. Rarity means how few people reviewed the game, and the review score became level stars ([0009](../decisions/0009-visual-direction-collectible-card.md), [0019](../decisions/0019-rarity-by-obscurity-and-level-stars.md)).
- Art comes straight from Steam's CDN, not through Vercel's image optimizer ([0015](../decisions/0015-steam-art-from-steam-cdn.md)).

### 2. Guests, swipes and the want list

Migration `0003` adds `users`, `sessions`, `swipes` and `wishlist_items`.

- `recordSwipe` (`src/lib/deck/swipes.ts`) writes the swipe and the want-list row **in one transaction**. Swiping a game again overwrites the old direction (an upsert on user + game).
- `dealCards` (`src/lib/deck/deck.ts`) deals 10 cards, never one you've swiped. The deck asks for more when 4 are left (`REFILL_AT`), so it never runs dry.

### 3. The deck

- `StackCard.tsx` is one card: drag, throw, snap back, the stamps, the deal-in animation.
- `Deck.tsx` owns the stack, the buttons, undo, the keyboard and the HUD.

| Key           | Does                      |
| ------------- | ------------------------- |
| ← / →         | Pass / want               |
| ↑             | Flip the card to its back |
| Enter         | Open the game on Steam    |
| Z / Backspace | Undo the last swipe       |
| M             | Mute                      |
| Esc           | Flip the card back        |

### 4. The card's back

Swipe up, or press ↑, and the card flips over to show specs, makers, the latest patch, a review link and a gallery of screenshots and trailers ([0016](../decisions/0016-card-details-on-swipe-up.md), [0017](../decisions/0017-media-in-sheet-and-card.md)).

- `GET /api/games/:appid/details` fetches those from Steam the first time and caches them in `game_details`: 7 days for store data, 1 day for patch dates. Vercel's CDN may keep a response for an hour.
- `details-cache.ts` shares one request per game between prefetching (the top cards) and opening the back.

Sexual content is filtered out of the catalog by default ([0018](../decisions/0018-adult-content-filter.md)).

### 5. Game feel

[0020](../decisions/0020-game-feel-playmat-physics-sound-progression.md): the playmat, card weight and tilt, the flip, the nine sounds, and **collector progression**:

- XP per swipe: 1 for a pass, 3 for a want, 2 more for a Holo.
- Levels that each take 20 XP more than the last, with titles from Drifter to Legend.
- Nine achievements (first pick, a Holo pull, a night-owl session...).

The rules are pure functions in `src/lib/progression/progression.ts`; `store.ts` saves them (migration `0005`).

### 6. The binder

[0021](../decisions/0021-binder-and-per-card-steam-handoff.md): `/binder`, pages of 9 sleeves.

- `src/lib/binder/sorting.ts` sorts and pages in the browser.
- `src/lib/binder/binder.ts` loads the binder and marks a game **Sent** (`sent_to_steam_at`, first click only).
- Removing a card turns its swipe into a pass, so the deck never deals it again.

### 7. Opening a game

[0022](../decisions/0022-open-games-steam-app-first.md): `openGame()` in `src/lib/steam/open.ts`. On a desktop it tries the Steam app (`steam://store/<appid>`), waits 900 ms to see whether the page loses focus, and opens the store website if it didn't. Phones and tablets go straight to the website. If the browser blocks the new tab, a notice offers a plain link.

### 8. Onboarding

[0023](../decisions/0023-onboarding-three-games-you-love.md): migration `0006` adds `starter_picks` and `users.onboarded_at`.

- A first visit shows `StarterPicks` instead of the deck.
- `dealCards` deals 7 cards from your 400 best matches, plus 3 wildcards from anywhere.

### 9. Browser tests

[0024](../decisions/0024-browser-tests-playwright-axe.md):

```powershell
pnpm add -D @playwright/test @axe-core/playwright
pnpm exec playwright install chromium
pnpm e2e
```

Six tests run on a phone and on desktop Chrome: 12 runs. They start their own guests on `127.0.0.1` and delete them afterwards.

## Code walkthrough

For a map of the whole repo, start with the [code tour](../code-tour.md). For this milestone, read in this order:

1. **`src/app/page.tsx`.** The whole request in 30 lines: the user from the cookie, the picker or the deck, then three queries in parallel (`Promise.all`).
2. **`src/app/_lib/session.ts`** and **`src/lib/session/`.** The cookie's flags, each with its reason, and why only the token's hash is stored.
3. **`src/lib/deck/deck.ts`.** One SQL query with CTEs, in the order you'd explain it: taste → eligible → best matches → matched → wildcards.
4. **`src/app/actions.ts`.** Every entry point from the browser, each validated with Zod first.
5. **`src/components/deck/StackCard.tsx`.** `onDragEnd` decides want / pass / flip from distance _or_ speed; `throwIt` carries the release speed into the throw.
6. **`src/components/deck/Deck.tsx`.** The optimistic swipe, undo, the refill, and `track()`, which remembers saves still in flight so the Binder link can wait for them.
7. **`src/lib/progression/progression.ts`.** Pure rules, so the tests read like the rulebook.
8. **`src/components/binder/Binder.tsx`.** The page turn: `AnimatePresence` with a `custom` direction, so the leaving and arriving pages know which way to turn.
9. **`src/lib/steam/open.ts`.** About 60 lines of browser behavior, with comments on what can't be detected.
10. **`e2e/`.** `axe.ts` (which rules, which severities fail), then the two spec files.

## Verify it works

```powershell
pnpm test        # 85 unit tests
pnpm e2e         # 12 browser runs: 6 tests × phone and desktop (needs .env.local)
pnpm build
```

Checked by hand in the browser while building:

- **Onboarding:** search finds "hollow knight"; 3 picks deal a deck on taste (Stardew Valley, Terraria and Hollow Knight dealt TUNIC, Salt and Sanctuary, Cave Story+...); "Pick again" comes back pre-filled; "Keep my current picks" keeps them.
- **Binder:** 20 cards over 3 pages; turning by buttons, ← →, and dragging; Rarest puts Holos first; Wishlist marks a card Sent; Remove takes two taps and the game becomes a pass.
- **Reduced motion:** an e2e test turns it on and plays with the keyboard alone: pass, undo, want.

### Your step: 50 swipes on your phone

The roadmap's first "done when" is about feel on a real phone, which only you can judge. Open the pull request's Vercel preview on your phone and swipe 50 cards in a row. Note anything that stutters, and where.

## What can go wrong

All of these happened while building this milestone:

| Symptom                                                          | Cause                                                                                      | Fix                                                               |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------ | ----------------------------------------------------------------- |
| The build fails because the browser bundle tries to include `pg` | A client component imported a module that imports the database                             | Split the pure code into its own file (`sorting.ts`, `rules.ts`)  |
| Binder pockets came out different widths and overlapped          | Grid items default to `min-width: auto`, so long content stretched them                    | `width: 100%; min-width: 0` on the sleeve                         |
| The mini card's padding was 15px instead of 2px                  | `cqi` on the container element itself resolves against an _outer_ container                | Plain `px` on the container; `cqi` only inside it                 |
| Card names were cut in half                                      | A grid row with `overflow: hidden` may shrink below its content                            | `min-height: 2.04em` (two lines) on the name                      |
| On `127.0.0.1`, the page rendered but nothing responded          | Next.js blocks its dev scripts on an origin it doesn't know                                | `allowedDevOrigins: ["127.0.0.1"]` in `next.config.ts`            |
| Console error: "Blocked call to navigator.vibrate"               | A haptic buzz ran before the person had clicked anything                                   | `buzz()` checks `navigator.userActivation.hasBeenActive` first    |
| The fallback tab always reported "blocked"                       | `window.open(url, "_blank", "noopener")` returns `null` by design, even when the tab opens | Open without it, then set `tab.opener = null` by hand             |
| "Skip" erased someone's picks when they came back to change them | Skip saved an empty list                                                                   | Skip only marks onboarding finished                               |
| axe reported low contrast on the card's back, but only sometimes | It scanned mid-flip, when the text was half transparent                                    | The test waits for the flip to finish                             |
| A game wanted just before tapping Binder was missing from it     | The optimistic swipe hadn't been saved when the server rendered the binder                 | The Binder link waits for pending saves (`track()` in `Deck.tsx`) |
| The test read the wrong top card                                 | During the throw animation, two cards are briefly marked as the top                        | Wait until exactly one is                                         |
| `target.closest is not a function` on a key press                | A keydown sent to `window` has `window` as its target, not an element                      | Check `event.target instanceof Element`                           |

## Interview talking points

- "Swipes are optimistic: the card leaves instantly and the save runs in the background. My browser tests caught the cost of that: a game wanted just before opening the binder could be missing, because the binder renders on the server. I fixed it by tracking saves in flight and having the Binder link wait for them."
- "Guest sessions store only a SHA-256 hash of the token, so a leaked sessions table can't log anyone in. The cookie is HttpOnly, Secure, and SameSite=Lax, and every Server Action validates its input with Zod, because anyone can POST to it."
- "The first deck isn't random: three favorite games make a taste vector from their TF-IDF tag scores, and one SQL query deals 7 cards at random from the 400 best matches plus 3 wildcards. It ran in under half a second over about 8,000 games."
- "Reduced motion isn't 'turn animation off'. A card has to follow your finger, so motion you cause always runs, and motion that plays by itself follows the setting."
- "Accessibility is a failing test, not a checklist. axe runs on every screen, on a phone and on desktop. Its first run found four real problems, including contrast: my accent red was 4.2:1, so I added a deeper red for small text."
- "Opening a game in the Steam app can't be detected directly, because a page can't tell whether a `steam://` link worked. So I watch for the page losing focus, and fall back to the website within the browser's one-second window for opening tabs. I documented the cases where both can open."
