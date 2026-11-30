# 0017. Screenshots and trailers: a gallery in the details sheet, cycling art on the card

- **Status:** Accepted. The gallery now sits on the card's back ([0020](0020-game-feel-playmat-physics-sound-progression.md)) instead of in a sheet.
- **Date:** 2026-11-30
- **Supersedes:** the 30-day cache lifetime for specs in [0016](0016-card-details-on-swipe-up.md) (store data is now cached for 7 days)

## Context

After trying the deck, you asked whether cards could show **video or images**. The store `appdetails` call we already make for system requirements turned out to include both:

- `screenshots[]`: a 600×338 thumbnail and a 1920×1080 full-size image (Stardew Valley has 16; Elden Ring 10).
- `movies[]`: trailers, now **only as streaming manifests** (`hls_h264` `.m3u8`, plus DASH). The plain MP4/WebM files older tutorials use are gone.
- Steam's video CDN answers with `Access-Control-Allow-Origin: *`, so a web player can fetch the stream from our pages. Variants go from 480p (1.4 Mbps) to 1080p (5.8 Mbps).

## Options considered

**A. A gallery in the details sheet, plus screenshots cycling in the top card's art (chosen)**

- Pros: much more to judge a game by; costs no extra Steam calls (same response as the specs); screenshot thumbnails are small (~50 KB); video only downloads when someone presses play.
- Cons: the art window doesn't always show the logo banner.

**B. Gallery in the details sheet only**

- Pros: simplest; the card stays exactly as approved.
- Cons: media is always one gesture away.

**C. Autoplay the trailer on the card**

- Pros: the most alive.
- Cons: several MB per card on mobile data; battery; distracting while reading.

## Decision

Option A.

- **Data:** `game_details.media` caches up to 8 screenshots and 3 trailers (Steam's "highlight" trailers first). It's refreshed together with the specs, which share the same call, every **7 days**. Rows cached before media existed refresh on their next open.
- **Sheet:** a horizontal, snapping gallery opens the sheet: trailers first, then screenshots, with the next tile peeking in. A screenshot opens at full size in a new tab.
- **Playback:** Safari plays HLS natively. Other browsers load `hls.js` only when **Play** is pressed, capped to the player's size (`capLevelToPlayerSize`), so a phone never downloads 1080p for a 330-px tile.
- **Card:** the deck's top card shows its banner first (it carries the logo), then cycles through 3 screenshots every 3.2 s, with progress segments. It doesn't cycle under reduced motion.

## Consequences

- Specs can be up to 7 days old instead of 30. That's harmless, and it keeps trailers current.
- If a stream fails (an unsupported browser or a network error), the tile says so and points to the game's Steam page.

## Revisit if

- Data use matters more (e.g. a "data saver" setting): don't cycle on cellular, or show only the banner.
