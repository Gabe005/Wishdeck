# Wishdeck

Swipe through Steam games like a deck of cards. Swipe right to want a game, left to pass. The more you swipe, the better the deck learns your taste. Your library and want list also reveal your **Gamer Type**.

**Status:** Milestone 0 (project setup) is done and deployed. Milestone 1 (the Steam game catalog) is in progress. See the [roadmap](docs/roadmap.md) and the [setup chapter](docs/build-guide/00-setup.md).

## Run it locally

```powershell
pnpm install
neon env pull     # needs the folder linked by `neon init` (see the setup chapter); or copy .env.example to .env.local
pnpm dev          # http://localhost:3000, and /api/health
```

Checks: `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm build`.

## What it does

- **Swipe deck.** Each card shows a game's name, banner art, Steam review score, price and a one-line summary. Tap a card to open the game in the Steam app, or on its store page in your browser.
- **Want list.** Swipe right and the game goes into your Wishdeck want list. A "Send to Steam" screen then hands each game to Steam in one click. ([Why it works this way](docs/decisions/0003-wishlist-in-app-with-steam-handoff.md).)
- **Smarter with Steam.** You can start swiping as a guest. You can also sign in through Steam, which imports your library, playtime and wishlist so recommendations fit you from the first card.
- **Gamer Type.** Your own collectible "player card", built from what you own, play and want.

## Documentation

Start at [docs/README.md](docs/README.md). It gives the reading order: roadmap, architecture, Steam data sources, decision records, and then a build-guide chapter for each milestone.

## Tech at a glance

Next.js + TypeScript · Postgres on Neon · hosted on Vercel · GitHub Actions for the nightly catalog refresh · data from the Steam Web API, Steam store endpoints and SteamSpy.

---

Wishdeck is not affiliated with or endorsed by Valve Corporation. Steam and the Steam logo are trademarks and/or registered trademarks of Valve Corporation in the U.S. and/or other countries.
