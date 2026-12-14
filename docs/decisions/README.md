# Decision records

Each file here is an **Architecture Decision Record (ADR)**. It covers one decision: the options we weighed with their pros and cons, what we picked, and what that choice costs us. They're short on purpose.

Why keep them: six months from now, or in an interview, the hard question is rarely "what does this code do?" It's usually "why is it built this way and not the obvious other way?" These files answer that.

**Rules**

- An accepted record is never rewritten. If we change our minds, we add a new record that says `Supersedes 000X`, and mark the old one `Superseded by 000Y`.
- Status is one of: _Proposed_, _Accepted_, _Superseded_.
- Every record has the same sections: Context → Options considered → Decision → Consequences → Revisit if.

| #                                                              | Decision                                                                                          | Status   |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | -------- |
| [0001](0001-platform-responsive-web.md)                        | Ship a responsive web app (installable PWA), not a native app                                     | Accepted |
| [0002](0002-stack-nextjs-typescript.md)                        | Build full-stack in Next.js + TypeScript                                                          | Accepted |
| [0003](0003-wishlist-in-app-with-steam-handoff.md)             | Swipe right saves to our own want list, with a one-click handoff to Steam                         | Accepted |
| [0004](0004-accounts-guest-first-steam-optional.md)            | Guests can swipe immediately; Sign in through Steam is optional                                   | Accepted |
| [0005](0005-catalog-prebuilt-ingestion.md)                     | Pre-build the game catalog in our own database                                                    | Accepted |
| [0006](0006-recommender-tag-vectors.md)                        | Recommend with tag vectors that learn from swipes                                                 | Accepted |
| [0007](0007-gamer-type-handwritten-archetypes.md)              | Gamer Type uses hand-written archetypes picked by rules                                           | Accepted |
| [0008](0008-hosting-vercel-neon.md)                            | Host on Vercel + Neon Postgres, ingest on GitHub Actions                                          | Accepted |
| [0009](0009-visual-direction-collectible-card.md)              | Visual direction: collectible trading cards                                                       | Accepted |
| [0010](0010-process-milestones-with-checkpoints.md)            | Build in milestones with a review checkpoint after each                                           | Accepted |
| [0011](0011-docs-markdown-in-repo.md)                          | Documentation lives as Markdown in the repo                                                       | Accepted |
| [0012](0012-name-wishdeck.md)                                  | The app is called Wishdeck                                                                        | Accepted |
| [0013](0013-db-driver-node-postgres.md)                        | Connect with node-postgres + Vercel's attachDatabasePool (supersedes part of 0002)                | Accepted |
| [0014](0014-catalog-from-steam-getitems.md)                    | Build the catalog from Steam's app list + GetItems, without SteamSpy (supersedes part of 0005)    | Accepted |
| [0015](0015-steam-art-from-steam-cdn.md)                       | Serve game art straight from Steam's CDN, not through Vercel's image optimizer                    | Accepted |
| [0016](0016-card-details-on-swipe-up.md)                       | Swipe up for details: specs, makers, patch date and a link to reviews                             | Accepted |
| [0017](0017-media-in-sheet-and-card.md)                        | Screenshots and trailers: a gallery in the details sheet, cycling art on the card                 | Accepted |
| [0018](0018-adult-content-filter.md)                           | Keep sexual content out by default: descriptors 3 and 4, and the Hentai tag                       | Accepted |
| [0019](0019-rarity-by-obscurity-and-level-stars.md)            | Rarity means obscurity; the review score becomes level stars (supersedes part of 0009)            | Accepted |
| [0020](0020-game-feel-playmat-physics-sound-progression.md)    | Game feel: playmat, card physics, flippable back, quiet sound, collector progression              | Accepted |
| [0021](0021-binder-and-per-card-steam-handoff.md)              | The want list is a 9-pocket binder, with a "Wishlist on Steam" button on each card                | Accepted |
| [0022](0022-open-games-steam-app-first.md)                     | Opening a game: the Steam app first, the store website as a fallback                              | Accepted |
| [0023](0023-onboarding-three-games-you-love.md)                | First visit: pick 3 games you love; their tags seed the deck                                      | Accepted |
| [0024](0024-browser-tests-playwright-axe.md)                   | Browser tests: Playwright with axe, run locally against the dev server                            | Accepted |
| [0025](0025-guest-merge-newest-swipe-wins.md)                  | Merging a guest into a Steam account: the newest swipe wins (supersedes part of 0004)             | Accepted |
| [0026](0026-steam-openid-hand-rolled-verifier.md)              | Steam sign-in: a hand-rolled OpenID verifier, a one-time state, and an origin allowlist           | Accepted |
| [0027](0027-steam-import-screen-and-refresh.md)                | Importing from Steam: a short import screen, a daily background refresh                           | Accepted |
| [0028](0028-private-profiles-name-the-exact-setting.md)        | Private Steam profiles: name the exact setting, with steps to fix it                              | Accepted |
| [0029](0029-m3-deck-exclude-owned-seed-from-playtime.md)       | Milestone 3 deck: skip what you own, seed from what you play                                      | Accepted |
| [0030](0030-sign-in-in-the-hud-valve-button.md)                | Sign-in lives in the HUD: Valve's button, then an avatar chip                                     | Accepted |
| [0031](0031-testing-sign-in-seeded-sessions.md)                | Testing sign-in: recorded Steam answers, seeded sessions, one real sign-in                        | Accepted |
| [0032](0032-m4-recommender-in-typescript-weighted-sampling.md) | Milestone 4 recommender: score in TypeScript, test on wishlist and library, sample by score       | Accepted |
| [0033](0033-popularity-prior-and-hidden-gem-slot.md)           | A popularity prior for accuracy, a hidden-gem slot for discovery, the reason printed on the card  | Accepted |
| [0034](0034-m5-gamer-type-scored-rules-stored-results.md)      | Milestone 5 Gamer Type: scored rules, results stored at import, private share links               | Accepted |
| [0035](0035-player-card-page-and-provisional-on-view.md)       | The player card at /me, reached from your level; provisional types worked out on view             | Accepted |
| [0036](0036-m6-two-prs-neon-branch-ci-throttled-speed-test.md) | Milestone 6: two PRs, a Neon branch per CI run, a throttled speed test, a free vercel.app address | Accepted |
| [0037](0037-navy-tournament-playmat.md)                        | Backgrounds: a navy tournament playmat under every page                                           | Accepted |
| [0038](0038-rate-limits-postgres-fixed-window.md)              | Rate limits: a fixed-window counter in Postgres, by session or address                            | Accepted |
