# 05. Gamer Type

> Milestone 5 · [Roadmap](../roadmap.md#m5-gamer-type) · Decisions: [0007](../decisions/0007-gamer-type-handwritten-archetypes.md), [0034](../decisions/0034-m5-gamer-type-scored-rules-stored-results.md), [0035](../decisions/0035-player-card-page-and-provisional-on-view.md)

## Goal

At the end of this chapter, everyone who has played or swiped enough gets a **player card**: a holo card naming what kind of player they are, with their real numbers in hand-written copy.

1. **Signed in through Steam**, the type comes from where your hours go, is worked out at each import, and can be shared through a private link.
2. **As a guest**, after 30 swipes you get a _provisional_ type from your right swipes, stamped as such. It changes as you swipe and can't be shared.
3. **A shared link** shows the card to anyone holding it, with a link preview drawn from your stats. You can take it down, and the old link then shows nothing.

## Concepts you need

**Features.** The engine never looks at a library directly. It first boils it down to a handful of numbers ("features"): what share of your hours go to strategy games, how much of your library is unplayed, the median release year of what you play. Every rule reads only these, so a rule can be tested with a made-up set of numbers.

**Tag groups.** "A strategy game" isn't one Steam tag: it's Strategy, Turn-Based Strategy, 4X, RTS and a few more. A game counts for a group when any of the group's tags is in its **top 7** tags (the ones most players applied). A game counts once per group, however many of the group's tags it has. Groups overlap, so the shares don't add up to 100%.

**Scored rules, not first match.** Each of the 14 archetypes gives your features a score from 0 to 1, and the highest wins. A tie goes to the more specific type (a _priority_), so a shooter fan who plays online is The Night-Shift Shooter before The Squad Leader. If nothing reaches **0.35**, you're **The Tourist**. Modifiers (Backlog Dragon, Bargain Hunter...) work the same way with a bar of 0.5.

**A ramp.** Most scores are one shape: 0 below some value, 1 above another, a straight line between. "The Tactician" is a ramp from 20% to 70% of your hours in strategy games. Tuning a type means moving those two numbers, and the tests pin what each change does.

**Coverage.** Your library holds games the catalog skips (it keeps only well-reviewed listed games), and those have no tags. Hours in them still count towards your total, but not towards any genre. Coverage is the share of your hours we could read tags for, shown on the page.

**Provisional.** With under 10 readable hours, the same engine runs on your right swipes instead, one swipe standing in for one hour. Types that need playtime (The One-Game Devotee, Backlog Dragon) simply can't score.

## How a type is picked, in plain words

1. **Gather** (`store.ts`, two queries): owned games with playtime, the Steam wishlist, every swipe, and the catalog facts (tags in order, release year, reviews, price) for each of those games.
2. **Boil down** (`features.ts`): weigh each game by its hours (or 1 per right swipe), then compute the group shares, the top 3 tags, totals, the backlog, the most-played game, weighted medians and the rest.
3. **Score** (`archetypes.ts`, `engine.ts`): every archetype and modifier scores the features; sort by score, then priority. Below the bar, The Tourist; no modifier below 0.5.
4. **Write** (`copy.ts`): fill the archetype's and modifier's templates with your numbers, and pick the card's three stats. The words are never stored: the stored features are re-described on every render, so fixing a typo fixes every card, including shared ones.

## A worked example, with real numbers

From `pnpm type:sample` on a real signed-in account (3,053 hours across 93 games):

| Group    | Share of tagged hours |
| -------- | --------------------- |
| social   | 58%                   |
| story    | 33%                   |
| fighting | 32%                   |
| shooter  | 28%                   |
| strategy | 13%                   |

- **The Squad Leader** ramps from 35% to 80% of hours in social games: about (58 − 35) / (80 − 35) → **0.50**.
- **The Frame-Data Fiend** ramps from 15% to 50% in fighting games: about (32 − 15) / (50 − 15) → **0.47**.
- **The Night-Shift Shooter** ramps from 20% to 70%: about (28 − 20) / (70 − 20) → **0.16**.

(The table's shares are rounded; the scores, as the script prints them, come from the exact ones.) Squad Leader wins by three points. The modifier is **Hard to Please**: 9% right swipes over 53 cards, where the ramp from 25% down to 10% scores 1. The card reads _"58% of your hours go to games with other people in them. Your friends' Friday nights are not entirely their own."_ Coverage was 80%: a fifth of those hours are in games the catalog doesn't have.

That near-tie is worth knowing: a few more hours of fighting games would flip the type. The page's "How this was worked out" panel shows exactly that list, so a surprising result explains itself.

## Steps

### 1. The engine (first pull request)

Pure functions in `src/lib/gamer-type/`: `types.ts`, `groups.ts`, `features.ts`, `archetypes.ts`, `engine.ts`, `copy.ts`, and one sample profile per archetype in `gamer-type.test.ts`. Nothing there touches the database or the clock.

### 2. Store the result

A `gamer_types` table (migration `0008`): one row per person with the picked ids, the features and scores as `jsonb`, when it was worked out, and the share code. `computeGamerType` loads, scores and upserts. The Steam import calls it after its transaction, so a failure here can't undo an import.

### 3. The player card page

`/me` streams in like the deck. `typeForCard` returns the stored type for a library, or works out a provisional one on each visit ([0035](../decisions/0035-player-card-page-and-provisional-on-view.md)). With neither 10 hours nor 30 swipes, the page shows how far along you are instead. The level chip in the deck's HUD links here, and the "Read the Room" achievement at 30 swipes says so.

### 4. Share links

"Share my card" sets a random 10-character code (no look-alike letters, about 50 bits); `/t/<code>` reads it. "Stop sharing" sets it back to null, so the link dies for good and sharing again makes a new one. Codes are checked against a pattern before the database is asked, and a never-made code and a withdrawn one get the same page.

### 5. The share image

`src/app/t/[code]/opengraph-image.tsx` draws a flat print of the card with `ImageResponse`. Satori can't read the WOFF2 web fonts, so the same three typefaces sit in `assets/fonts/` as WOFF, with their licences.

## Code walkthrough

Read in this order:

1. **`src/lib/gamer-type/types.ts`.** `GamerInput` → `Features` → `GamerType`: the whole pipeline in three shapes.
2. **`features.ts`.** Where hours or swipes become weights, and the library-or-swipes switch.
3. **`archetypes.ts`**, then **`engine.ts`.** Each rule is one line; `rankRules` is the whole engine.
4. **`copy.ts`.** Typed templates: a template that reads a stat that doesn't exist fails `tsc`. Also the card's stats and the "closest types" list.
5. **`store.ts`.** The two queries, storing with an upsert, and sharing. `fromRow` refuses a stored id the code no longer knows, and the page works the type out again.
6. **`src/app/me/page.tsx`**, **`src/components/gamer-type/PlayerCard.tsx`**, **`ShareControls.tsx`.** The card is a client component only for its pointer tilt.
7. **`src/app/t/[code]/`.** The public page and its image.

## Verify it works

```powershell
pnpm test           # 230 unit tests; 62 of them Gamer Type's
pnpm type:sample    # the worked example above, for each signed-in account
pnpm e2e            # includes e2e/gamer-type.spec.ts: 3 tests, phone and desktop
pnpm build
```

Then in the browser:

1. As a new guest, open `/me`: "No Gamer Type yet", 0 / 30. Swipe 30 cards: the "Read the Room" toast appears. Tap your level: a provisional card, stamped.
2. Signed in through Steam: tap your level. Read your type and its copy. Open "How this was worked out" and check the runner-up makes sense.
3. Press **Share my card**, open the link in a private window: the same card, with "Deal me in". Paste the link into a chat app that shows previews to see the image.
4. Press **Stop sharing** and reload the private window: "This card isn't shared".

## What can go wrong

| Symptom                                                         | Cause                                                                                                        | Fix                                                                        |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------- |
| The card's foot spilled below the frame on long copy            | `aspect-ratio` fixed the height, and the face was `height: 100%`                                             | A 5:7 _minimum_ height, with the frame and face as flex children that grow |
| The details panel's paragraphs touched each other               | Grid `gap` on `<details>` doesn't reach its content in Chrome                                                | A wrapper `div` inside with its own grid                                   |
| The PROVISIONAL stamp hid the type's name                       | Placed like the deck's WANT stamp, high on the card                                                          | Moved low, over the flavor box's corner, where there's blank space         |
| A card's top tag read "4X" instead of "Strategy"                | When tags weigh exactly the same, the engine breaks ties alphabetically; only made-up fixtures tie like that | Left as is: real hours never tie. The test says so                         |
| A shared preview in a font that isn't ours                      | `next/og` falls back to Geist when given no font                                                             | WOFF copies of our three typefaces in `assets/fonts/`                      |
| A type stored by older code names an archetype that was renamed | Ids live in `jsonb` and text columns, not an enum                                                            | `fromRow` returns null for an unknown id, and the type is worked out again |

## Interview talking points

- "Gamer Type is a rules engine, but scored, not first-match: every archetype rates you from 0 to 1 and the best wins, with a priority for ties. That's why the page can show the runner-up, and why a weak best match falls back to The Tourist instead of a wrong label."
- "Rules read features, not raw data. Features are a dozen numbers, so every archetype has a hand-made sample profile in the tests, plus tests for the overlaps, like shooter fans who also play online."
- "The copy is typed TypeScript templates. If a template uses a stat the engine doesn't produce, the build fails, not a user's page."
- "I store the features, not the sentences. A copy fix reaches every card, even ones already shared, and the share image re-renders from the same numbers."
- "Sharing is private by default: a random 50-bit code made only when you press Share, `noindex`, and taking it down kills the link for good. A withdrawn code and a never-made one look identical, so codes can't be probed."
- "Guests get the same engine on their swipes. One code path, one test suite; types that need playtime simply score zero."
