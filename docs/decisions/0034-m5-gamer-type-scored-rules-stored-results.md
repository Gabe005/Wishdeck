# 0034. Milestone 5 Gamer Type: scored rules, stored results, private share links

- **Status:** Accepted
- **Date:** 2026-12-12
- **Refines:** [0007](0007-gamer-type-handwritten-archetypes.md) (how the hand-written archetypes are picked, stored and shared)

## Context

[0007](0007-gamer-type-handwritten-archetypes.md) settles what Gamer Type is: about 15 hand-written archetypes plus a modifier, picked by rules, with your real stats filled into the copy. It leaves the build open. Two facts from earlier milestones shape the choices:

- `owned_games` has no foreign key to the catalog on purpose (M3), so many owned games have no tags.
- The holo card is a CSS animation, and a link preview has to be a still PNG.

## Options considered

### 1. How the engine picks a type

**A. First match wins.** Archetypes sit in priority order; the first true rule is your type.

- Pros: the simplest possible engine.
- Cons: the answer depends on the order of the list, and the engine can't say how strong a match is.

**B. Every archetype scores 0 to 1; the highest wins (chosen)**

- Pros: it is what 0007's "strongest match" means. Tests can check the runner-up type as well as the winner, and a weak best match falls back to The Tourist.
- Cons: the score curves need tuning.

**C. Rules as data (JSON)**

- Pros: rules change without code.
- Cons: a small rule language to build and no type checking, for nothing a one-person project needs.

### 2. Owned games outside the catalog

**A. Tag stats use catalog games only; whole-library stats use everything (chosen for now)**

- Pros: no extra data. Most hours go to popular games, which the catalog has.
- Cons: some hours have no tags. The engine reports the share of hours it could read ("coverage"), so we know if this bites.

**B. Fetch tags for the missing games at import** (into a separate small table). Pros: full coverage. Cons: a heavier import and another table.

**C. Add them to the catalog.** Cons: breaks the catalog's quality filter ([0005](0005-catalog-prebuilt-ingestion.md)).

### 3. When the type is worked out

**A. On every page view.** Pros: nothing stored. Cons: a shared link changes under people, and the share image reruns the queries.

**B. At import, stored with the stats it used (chosen)**

- Pros: fast pages; a shared result stays put until your next library refresh.
- Cons: a `gamer_types` table, recomputed on each import and after the guest's swipes.

### 4. The share link

**A. By Steam ID** (`/u/7656…`). Cons: points at your Steam profile, and anyone can look up anyone.

**B. A random code per result, made only when you press Share (chosen)** (`/t/k3f9q2`).

- Pros: private by default, unguessable, can be taken down.
- Cons: one more column and a "stop sharing" control.

**C. The stats packed into the URL.** Cons: long links that anyone can edit to fake a result.

### 5. The share image

**A. Next's `opengraph-image.tsx` with `ImageResponse` (chosen)**

- Pros: built in, cached, draws your real stats.
- Cons: flexbox only, a 500 KB bundle limit, TTF/OTF fonts only, no animation. The image is a flat print of the card on a pre-made foil texture, not the live holo.

**B. A headless-browser screenshot of the page.** Pros: pixel-identical. Cons: heavy, and a poor fit for Vercel functions.

**C. One static image per archetype.** Pros: trivial. Cons: no personal stats, so far less worth sharing.

### 6. The guest's provisional type (after 30 swipes)

**A. The same engine, fed by swipes (chosen)**

- Pros: one engine, one test suite. Right swipes stand in for hours; archetypes and modifiers that need playtime simply can't score.
- Cons: a few lines of guest copy per archetype.

**B. A separate, smaller guest set.** Cons: twice the copy to write and keep in tune.

### Copy

Typed TypeScript template functions, not Markdown: a template that uses a stat the engine doesn't produce fails `tsc`, not a page render.

## Decision

1B, 2A, 3B, 4B, 5A, 6A, and copy in TypeScript.

Guests see their provisional type but sharing needs Steam sign-in in this first pass: a share of 30 swipes says little, and "sign in to share your card" is a reason to connect Steam.

### How a tag group is measured

"Strategy leads your playtime" becomes: the share of your tagged hours spent in games that carry a Strategy-family tag among their **top 7 Steam tags** (by how many players applied it). It reads naturally in copy ("62% of your hours go to strategy games") and a game counts once per group, however many of the group's tags it has. Groups overlap, so the shares don't sum to 1.

## Consequences

- `src/lib/gamer-type/` holds pure functions (features, scoring, copy), as `src/lib/recommender/` does; a thin loader reads the database.
- The top game may have no name when it isn't in the catalog: copy falls back to "one game". Revisit by storing names at import (`include_appinfo=true` on `GetOwnedGames`).
- Sample profiles in the tests pin each archetype, its runner-up behavior and the Tourist fallback.

## Revisit if

- Coverage is low for real libraries: switch to 2B.
- Guests ask to share their provisional card: allow it, labelled "provisional".
- The copy starts to feel repetitive across friends: AI flavor text on top, per 0007.
