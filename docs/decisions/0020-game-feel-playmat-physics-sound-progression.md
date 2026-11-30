# 0020. Game feel: a playmat, card physics, a flippable back, quiet sound and collector progression

- **Status:** Accepted
- **Date:** 2026-11-30
- **Supersedes:** the details _sheet_ in [0016](0016-card-details-on-swipe-up.md) and [0017](0017-media-in-sheet-and-card.md). What the details show is unchanged; they now appear on the card's back instead of in a bottom sheet.

## Context

After the first playable deck you said three things: the details view looked "meh", the site didn't "scream Gamer", and you asked whether cards could have **drag physics** and **sound effects**. You chose, for this round:

- a **card-game playmat** as the art direction,
- **flipping the card** to show its details on the back,
- sound **on by default, quiet, with a mute button**,
- **extras:** a reveal moment for Holo cards, a collector level with XP, and achievement toasts.

One discovery shaped the work. **Your system has "reduce motion" turned on.** The browser reports `prefers-reduced-motion: reduce`, and the deck honored it by switching off the drag rotation, the throws and the cycling art. That explains part of "not satisfying": most of the motion we'd built never ran on your machine.

## Options considered

### Art direction

**A. Card-game playmat (chosen):** felt texture, lamp light, a printed border, zones for the draw pile, the play area and your collection.

- ✅ Extends the collectible-card idea from [0009](0009-visual-direction-collectible-card.md) to the whole screen: the table the cards sit on.
- ✅ Gives swipes somewhere to _go_: a wanted card flies into the collection slot.
- ❌ More layers to keep readable on a small phone screen.

**B. Arcade / neon HUD:** dark, glowing type, scanlines.

- ✅ Reads "gamer" instantly.
- ❌ The look most likely to drift into generic "gamer" UI, and it fights the printed card stock.

**C. Keep the plain table:** polish only the details view.

- ✅ Least work.
- ❌ Doesn't answer "not Gamer enough".

### Details view

**A. Flip the card to its back (chosen):** the same rarity frame, with a stat sheet on the stock.

- ✅ It's what you'd do with a real card, and it keeps the card as the one object on screen.
- ❌ Less room than a sheet, so the content has to be denser: stat blocks instead of paragraphs.

**B. Keep the bottom sheet, restyled.** ✅ Already built. ❌ Still a generic phone pattern.

### Sound

**A. Synthesized with the Web Audio API, quiet, on by default, with mute (chosen)**

- ✅ No audio files to license, host or load. Every sound is a few oscillators and filtered noise, made in code.
- ✅ Each sound can be tuned in code (pitch, length, loudness).
- ❌ Synthesized sounds can sound cheap if overdone. Kept short and quiet (master volume 0.22).

**B. Recorded sample files.** ✅ Richer sound. ❌ Licensing, file weight, and a loading step before the first swipe.

**C. Off by default.** ✅ Never surprises anyone. ❌ Most people would never find it, and the feel you asked for is lost.

### Progression

**A. XP, levels and achievements, computed on the server (chosen)**

- ✅ A reason to keep swiping, and a payoff for finding Holos.
- ✅ The server judges rarity and counts swipes from the database, so the numbers can't be faked from the browser.
- ❌ One more table and more work per swipe (a few small queries in the same request).

**B. Client-only progress in localStorage.** ✅ Simple. ❌ Lost when you clear the browser or switch devices, and trivially editable.

## Decision

### Playmat

The home page is a felt mat (an SVG noise texture), lit from above, with a printed border. Three zones: the **draw pile** (three card backs), the **play zone** where the top card sits, and the **collection slot**, which shows the art of the last game you wanted and a count. The HUD across the top has the wordmark, your **level badge and XP bar**, a **mute** button and an **animations** toggle.

### Card physics (`src/components/deck/StackCard.tsx`)

- **Grab-point pivot:** a card grabbed above its middle turns one way and grabbed below turns the other, like a real card pivoting under your finger.
- **Velocity lean:** the card leans into fast drags in 3D and settles back on a spring.
- **Snap back:** a short drag springs back with a slight overshoot (stiffness 380, damping 17).
- **The next card lifts** as the top card is pulled away.
- **Throws keep their momentum:** a passed card flies off with the speed and spin you released it with. A wanted card flies into the collection slot.
- **Dealing:** new cards fly in from the draw pile.
- A swipe needs 110 px of travel or a 650 px/s flick, and an upward drag of 90 px flips the card.

### The card's back (`src/components/deck/CardBack.tsx`)

The card turns over in its rarity frame. The back holds the gallery ([0017](0017-media-in-sheet-and-card.md)), the title with its level stars ([0019](0019-rarity-by-obscurity-and-level-stars.md)), the developer and publisher, four stat blocks (rating gauge, review count, release year, last patch with a freshness meter), the **Loadout** (system requirements as icon chips) and Pass / Open in Steam / Want buttons.

### Holo reveal (`src/components/deck/HoloReveal.tsx`)

The first time a Holo reaches the top of your deck: a flash, sparks, a "Holo pull" banner, a chime and a short vibration on phones. It plays once per card.

### Sound (`src/lib/sfx/sfx.ts`)

Eight synthesized sounds: tick (crossing the swipe line), deal, want (a stamp thunk and a two-note chime), pass (a whoosh), flip, holo, level up and achievement. The mute button and the **M** key toggle them, and the choice is saved in the browser.

### Collector progression (`src/lib/progression/`)

- **XP:** pass +1, want +3, and +2 more for wanting a Holo. Undo takes the XP back.
- **Levels:** level _n_ starts at 20 × n(n−1)/2 XP (20 XP for level 2, 60 for level 3, 120 for level 4…), with titles from "Drifter" to "Legend".
- **Nine achievements**, each announced once in a toast: First Pick, Holo Pull, Wishful Thinker (10 wants), Deck Diver (50 swipes), Shuffle Master (250 swipes), Tough Crowd (50 passes), Bargain Hunter (want a game 75%+ off), Free Spirit (want 3 free games), Night Owl (swipe between midnight and 4 a.m. your time).
- Stored in `users.xp` and a `user_achievements` table (migration 0005).

### Animation preference (`src/lib/motion-preference.ts`)

- **Motion you cause yourself always runs:** a card turning as you drag it is direct feedback, which reduced-motion guidance allows.
- **Motion that plays by itself follows a preference:** throws, the flip, the deal, sparkles, the cycling art and the holo shimmer.
- That preference **follows the system setting by default**. The ✦ toggle in the HUD overrides it for Wishdeck only, saved in the browser, without changing the operating system.

## Consequences

- On your machine, Wishdeck starts with reduced animation, because your system asks for it. Press ✦ to turn full animation on.
- The bottom sheet (`DetailsSheet`) is gone, so [0016](0016-card-details-on-swipe-up.md) and [0017](0017-media-in-sheet-and-card.md) describe content that now lives on the back.
- The HUD now has a bar of controls, which needs care on narrow phones (checked at 375 px wide).
- Each swipe does a little more work on the server (XP, stats for achievements), still one request.
- Keyboard: ← pass, → want, ↑ flip, Esc flip back, Enter open in Steam, Z undo, M mute.

## Revisit if

- Testers find the sound annoying or never notice it: change the default, not the sounds.
- XP pacing feels slow or grindy after real use: tune the 20 × n(n−1)/2 curve and the XP values.
- The Holo reveal gets tiresome: reveal only the first Holo of each session.
