# Wishdeck

Swipe through Steam games like a deck of cards. Right to want a game, left to pass, up to flip the card and see the trailer and the numbers. The deck learns your taste as you go, and your library and swipes reveal your **Gamer Type**, a player card you can share.

**Play it: [wishdeck-app.vercel.app](https://wishdeck-app.vercel.app)**. No account needed; Steam sign-in is optional.

<p align="center">
  <img src="docs/media/demo.gif" width="260" alt="A phone screen: three starter games are picked, a deck is dealt, cards are swiped left and right, one is flipped to show its trailer and stats, and the binder opens with the wanted games.">
</p>

## What it does

<table>
  <tr>
    <td align="center"><img src="docs/media/picks.png" width="200" alt="The first screen: a grid of popular games as small cards, with three picked."></td>
    <td align="center"><img src="docs/media/deck.png" width="200" alt="The deck: a game card with its art, tags, the reason it was dealt, review score and price, above Pass, Flip and Want buttons."></td>
    <td align="center"><img src="docs/media/card-back.png" width="200" alt="A flipped card: trailer, developer, rating, review count, release year and last patch."></td>
  </tr>
  <tr>
    <td align="center"><b>Pick three games you love</b></td>
    <td align="center"><b>Swipe the deck</b></td>
    <td align="center"><b>Flip for the details</b></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/media/binder.png" width="200" alt="The binder: wanted games in card sleeves, each with a Wishlist button that opens Steam."></td>
    <td align="center"><img src="docs/media/player-card.png" width="200" alt="A Gamer Type player card: The Tactician, with hours played, games owned, top tags and a Backlog Dragon modifier."></td>
    <td align="center"><img src="docs/media/share-image.png" width="200" alt="The image a shared player card shows as its link preview in chat apps."></td>
  </tr>
  <tr>
    <td align="center"><b>Send wants to Steam</b></td>
    <td align="center"><b>Get your Gamer Type</b></td>
    <td align="center"><b>Share it</b></td>
  </tr>
</table>

- **A deck that learns.** Every card says why it was dealt ("Because you like Open World Survival Craft"). Recommendations come from each game's Steam tags, weighted by your swipes, with a slot kept for hidden gems ([ADR 0006](docs/decisions/0006-recommender-tag-vectors.md), [0033](docs/decisions/0033-popularity-prior-and-hidden-gem-slot.md)).
- **A binder, then Steam.** Wanted games go into your binder. Steam doesn't let other sites add to your wishlist, so each card has a button that opens the game in the Steam app, one tap from "Add to your wishlist" ([ADR 0003](docs/decisions/0003-wishlist-in-app-with-steam-handoff.md)).
- **Better with Steam, fine without.** Start as a guest. Sign in through Steam and your library, playtime and wishlist are imported, so the deck skips what you own and starts from what you play. What you swiped as a guest comes with you ([ADR 0004](docs/decisions/0004-accounts-guest-first-steam-optional.md)).
- **Gamer Type.** Fifteen hand-written archetypes, scored from your library and swipes, with modifiers like Backlog Dragon. Share it with a random link you can take down at any time ([ADR 0034](docs/decisions/0034-m5-gamer-type-scored-rules-stored-results.md)).
- **Feels like a card game.** Rarity by obscurity, levels and achievements, sound and physics on a tournament playmat, and every interaction works with the keyboard and with reduced motion.

## How it's built

Next.js 16 (App Router, Server Actions) and TypeScript · Postgres on Neon, through Drizzle · hosted on Vercel · Steam's store APIs for a nightly catalog of about 12,000 games, Steam's Web API and OpenID for sign-in.

- **Tested:** 247 unit tests (Vitest), and browser tests (Playwright) for every main flow, each scanned for accessibility with axe.
- **CI:** lint, format, typecheck, unit tests and a build on every push; then the browser tests run on a production build, against a throwaway copy of the database made for that run.
- **Fast:** a stranger is swiping in **under 10 seconds on a phone over Slow 4G**, measured by a throttled browser test in CI.

The [architecture overview](docs/architecture.md) has the full picture, and every choice is written down with the options it beat in [38 decision records](docs/decisions/README.md).

## Run it locally

You need Node.js 24+, pnpm, a Neon database and (for sign-in) a Steam Web API key. The [setup chapter](docs/build-guide/00-setup.md) walks through all of it.

```powershell
pnpm install
neon env pull     # or copy .env.example to .env.local and fill it in
pnpm db:migrate
pnpm ingest       # fill the catalog from Steam (the first run takes a while)
pnpm dev          # http://localhost:3000
```

| Command                                            | What it does                                    |
| -------------------------------------------------- | ----------------------------------------------- |
| `pnpm test`                                        | Unit tests                                      |
| `pnpm e2e`                                         | Browser tests against the dev server            |
| `pnpm e2e:speed`                                   | The 10-second speed test, on a production build |
| `pnpm readme:media`                                | Re-make this README's screenshots and GIF       |
| `pnpm lint`, `pnpm typecheck`, `pnpm format:check` | The rest of CI's checks                         |

## Documentation

The docs tell the story of how Wishdeck was built, one milestone at a time. Start at [docs/README.md](docs/README.md): the [roadmap](docs/roadmap.md), the [architecture](docs/architecture.md), the [decision records](docs/decisions/README.md), and a build-guide chapter for each milestone, from [setup](docs/build-guide/00-setup.md) to [launch](docs/build-guide/06-polish-and-launch.md).

---

Wishdeck is not affiliated with or endorsed by Valve Corporation. Steam and the Steam logo are trademarks and/or registered trademarks of Valve Corporation in the U.S. and/or other countries. Game data and art come from Steam.
