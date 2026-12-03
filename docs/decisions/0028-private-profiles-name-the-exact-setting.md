# 0028. Private Steam profiles: name the exact setting, with steps to fix it

- **Status:** Accepted
- **Date:** 2026-12-03

## Context

Steam hides player data in layers, and most layers fail **silently**. The spike ([steam-api.md](../steam-api.md#telling-privacy-settings-apart)) found four cases:

| Steam setting                           | What the Web API does                                              |
| --------------------------------------- | ------------------------------------------------------------------ |
| "My profile" not public                 | `GetPlayerSummaries` says `communityvisibilitystate` 1 or 2        |
| "Game details" not public               | `GetOwnedGames` answers `{}` with no error; the wishlist hides too |
| "Always keep my total playtime private" | games come back, every one at 0 minutes                            |
| Wishlist unreadable                     | `GetWishlistItemCount` answers `{}` instead of `{ count }`         |

"Game details: Friends only" is a common setting, so a generic "make your profile public" would be wrong advice for many people: their profile already is public.

## Options considered

**A. Name the exact case (chosen)**

- Pros: the advice matches the person's actual setting.
- Cons: four messages to write and test.

**B. One generic message**

- Pros: the simplest.
- Cons: wrong advice in the common case where the profile is public but Game details isn't.

**C. The exact case, and re-check on every visit**

- Pros: fixes itself the moment the setting changes.
- Cons: Steam calls on every visit for private users; the 24-hour refresh and "Check again" already cover it.

## Decision

Option A.

- `classify` and `privacyIssues` (`src/lib/account/privacy.ts`, pure, unit-tested) turn what Steam returned into a report and a list of issues, **most fundamental first**. A private profile hides everything under it, so until it's fixed it's the only thing said. Then Game details, which also hides the wishlist. Then the two finer settings.
- Each issue gets a title, one sentence on why it matters, numbered steps, a link to Steam's privacy settings page (`steamcommunity.com/my/edit/settings`), and **Check again**. The copy lives in `src/components/account/privacy-help.ts`.
- The import screen names the issue. When nothing at all could be read, its heading is "Nothing imported yet" and there's no sheet of zeros. When part is hidden, the stat says "Hidden", not 0.
- The account chip carries a small dot while Steam hides something, and its menu links back to the steps.
- Swipes keep working in every case: a private profile only means the deck can't use the library yet.
- Right after "Check again", a note says Steam can take a moment to apply a privacy change, so a change made a second ago that doesn't show yet isn't a dead end.

## Consequences

- People get advice that works on the first try, instead of a generic error.
- Steam doesn't document these behaviors. If one changes, the classification is wrong until the fixtures are re-recorded. The fixtures in `src/lib/steam/__fixtures__/` make that a quick check.

## Revisit if

- Steam changes how a hidden library or wishlist answers. Then re-run the spike and update the fixtures and `classify`.
