# 04. The recommender

> Milestone 4 · [Roadmap](../roadmap.md#m4-the-recommender) · Decisions: [0006](../decisions/0006-recommender-tag-vectors.md), [0032](../decisions/0032-m4-recommender-in-typescript-weighted-sampling.md), [0033](../decisions/0033-popularity-prior-and-hidden-gem-slot.md)

## Goal

At the end of this chapter, the deck is dealt by a recommender that:

1. **Learns from everything you've shown us**: hours played, your Steam wishlist, your swipes and your starter picks. Each swipe changes the next deal.
2. **Beats "just show popular games"**, measured offline on a real profile, with both numbers recorded below.
3. **Explains every card**: "Because you like Fighting + 2D Fighter", printed on the card.
4. **Keeps surprising you**: of every 10 cards, 7 are your best matches, 1 is a hidden gem and 2 are wildcards from tags you haven't explored.

## Concepts you need

**A game as a vector.** Every game has up to 20 Steam user tags, and each tag gets a number saying how much it defines that game. Line those numbers up, one slot per tag in the catalog, and a game becomes a point in a space with 425 dimensions (one per tag in use). Games with similar tags are points that sit in a similar _direction_.

**TF-IDF** (built in M1). A tag's number in a game is _how strongly players voted for it on that game_ (TF, term frequency) times _how rare the tag is across the catalog_ (IDF, inverse document frequency: $\ln \frac{N}{n_t}$). "Singleplayer" is on almost every game, so it says little; "Souls-like" is on few, so it says a lot. Each game's vector is then scaled to length 1, so a game with 20 tags doesn't outweigh one with 5.

**You as a vector.** Add up the vectors of the games you've shown an opinion on, each multiplied by how strong that opinion is. The result points in the direction of your taste.

**Cosine similarity.** The angle between two vectors: 1 if they point the same way, 0 if they share nothing, negative if they're opposed. Length doesn't matter, only direction, so someone with 2,000 hours and someone with 20 can have the same taste.

**The Wilson lower bound.** "97% positive" means little from 30 reviews and a lot from 30,000. The Wilson bound is the positive share we can be 95% sure of, given the count: 3 of 3 positive gives 0.44, 48,000 of 50,000 gives 0.96.

**Popularity bias.** Most people mostly play games that many others play. A recommender that ignores this treats a game with 300 reviews as just as likely a fit as one with 300,000. In a catalog where most games are obscure, the obscure ones then fill the list. Every real recommender has to choose how much to lean on popularity.

**Offline evaluation, hit rate@K.** You can't ask a recommender "are you good?", but you can test it on history: hide games we _know_ someone likes, ask for a top-50 without them, and count how many come back. Do the same with a dumb baseline (most popular games). If the clever method can't beat the dumb one, it isn't clever.

**K-fold.** Split the hidden-able games into 5 groups and run 5 times, hiding a different group each time. Every game is hidden exactly once, which matters when a wishlist has only 14 games.

**Weighted sampling (Gumbel top-k).** To draw 7 games at random but favor the best matches: give each game a key of $\text{score}/T$ plus random noise $-\ln(-\ln U)$, then keep the 7 highest keys. That is exactly the same as drawing one at a time with probability proportional to $e^{\text{score}/T}$, removing each pick from the pot, but done in one sort.

## The math, in plain words

```mermaid
flowchart LR
  S[Your signals<br/>library, wishlists,<br/>swipes, picks] --> U[Taste vector u]
  C[(Catalog vectors<br/>in memory)] --> R
  U --> R[Score every game<br/>taste × quality × popularity]
  R --> M[7 matches<br/>weighted draw from the top 300]
  U --> G[1 hidden gem<br/>best match in Gold + Holo,<br/>no popularity]
  U --> W[2 wildcards<br/>well reviewed, tags<br/>you haven't explored]
  M --> H[Hand of 10, shuffled,<br/>each with its reason]
  G --> H
  W --> H
```

### 1. Your taste vector

$$u = \sum_{\text{played}} \ln(1 + h_i)\, g_i \;+\; \sum_{\text{Steam wishlist}} 1.0\, g_i \;+\; \sum_{\text{wants}} 1.5\, g_i \;-\; \sum_{\text{passes}} 0.75\, g_i \;+\; \sum_{\text{starter picks}} 1.0\, g_i$$

In words: every game you played adds its tags, scaled by the log of the hours ($h_i$). 500 hours counts more than 5, but only about 3.5 times as much, not 100 times, so one obsession doesn't drown everything else. A game you own but never played adds nothing. Wanting a game adds its tags; passing subtracts them, at half the weight, because "not now" is weaker evidence than "I want this". The weights live in `DEFAULT_WEIGHTS` (`src/lib/recommender/taste.ts`).

The taste vector isn't stored anywhere: it's rebuilt from your signals on every deal, in about a millisecond, so a swipe counts on the very next deal.

### 2. The score

$$\text{score}(g) = \underbrace{\cos(u, g)}_{\text{taste}} \times \underbrace{(0.6 + 0.4\, q_g)}_{\text{quality}} \times \underbrace{p_g^{\,2}}_{\text{popularity}}$$

- **Taste** decides. It's the only factor that knows who you are.
- **Quality** ($q_g$, the Wilson bound) can move a score by at most 40%: a nudge, not an override.
- **Popularity** ($p_g$ is the log of the review count, scaled so the most reviewed game is 1) is the prior from [0033](../decisions/0033-popularity-prior-and-hidden-gem-slot.md). The log keeps it gentle: 5,000 reviews scores 0.53 and 500,000 scores 0.81. Squaring makes it matter. The evaluation below shows why it's there.

Games you own, have on your Steam wishlist, have swiped, picked as a starter, or already hold in the browser are never scored. Neither is anything rated below Positive.

### 3. The hand

- **7 matches**, drawn from the 300 best scores by weighted sampling with temperature $T = 0.03$: a game scoring 0.03 lower is $e \approx 2.7$ times less likely. Strict top 7 would deal the same cards on every refresh; uniform over 300 would make the 300th match as likely as the first ([0032](../decisions/0032-m4-recommender-in-typescript-weighted-sampling.md)).
- **1 hidden gem**: the same draw, but only among the Gold and Holo tiers (the least-reviewed 25% of the catalog) and **without** the popularity factor. The prior makes the deck accurate; this slot keeps rare pulls in it.
- **2 wildcards**: well-reviewed games (Wilson ≥ 0.8) whose two defining tags are ones you haven't explored: within 5% of your strongest tag, either way. A tag you keep passing on is clearly negative, so it doesn't count as "unexplored".
- **No taste yet** (a new guest who skipped the starter picks): 10 random Positive-or-better games with no reason, as in Milestone 2.

### 4. The reason

$u \cdot g$ is a sum over the tags the game has: each tag contributes (your weight) × (the game's weight). The two biggest positive contributions are the reason. A wildcard names its own two strongest tags instead, since by design you have none of them.

## A worked example, with real numbers

From `pnpm deck:sample` on my own profile, whose strongest tags are Open World (14.0), Character Customization (12.3), RPG (12.2) and Fighting (8.9). The first match it dealt was **Street Fighter 6**:

| Tag                     | The game's weight | Your weight | Contribution |
| ----------------------- | ----------------: | ----------: | -----------: |
| Fighting                |             0.535 |        8.91 |        4.766 |
| 2D Fighter              |             0.667 |        4.20 |        2.802 |
| Character Customization |             0.202 |       12.33 |        2.495 |
| eSports                 |             0.167 |        5.13 |        0.858 |
| Arcade                  |             0.234 |        3.57 |        0.836 |
| PvP                     |             0.147 |        5.56 |        0.819 |

- The length of the taste vector is $|u| = 49.24$; the game's is 1. Summing every shared tag's contribution and dividing by 49.24 gives $\cos(u, g) = 0.337$.
- Quality: 52,098 reviews, Wilson bound 0.797, so $0.6 + 0.4 \times 0.797 = 0.919$.
- Popularity: $\left(\ln(52{,}099) / 16.12\right)^2 = 0.454$.
- **Score: $0.337 \times 0.919 \times 0.454 = 0.141$.**
- The reason: the two biggest contributions, so **"Because you like Fighting + 2D Fighter"**. The 557 hours in Tekken 7 are why Fighting weighs 8.9.

The rest of that hand, with the reason each card printed:

| Game                              | Reason                                         |
| --------------------------------- | ---------------------------------------------- |
| Street Fighter 6                  | Because you like Fighting + 2D Fighter         |
| Fallout 4                         | Because you like Open World + RPG              |
| Dying Light: The Beast            | Because you like Open World + RPG              |
| Monster Hunter: World             | Because you like Character Customization       |
| There Are No Orcs                 | Something different: Auto Battler              |
| Halls of Torment: Prelude         | Hidden gem for fans of Character Customization |
| 再见断刀                          | Something different: Wuxia + Martial Arts      |
| NARUTO TO BORUTO: SHINOBI STRIKER | Because you like Fighting                      |
| FINAL FANTASY XII THE ZODIAC AGE  | Because you like JRPG + RPG                    |
| Raft                              | Because you like Open World Survival Craft     |

## Evaluation

`pnpm eval:recommender` hides games from every account signed in through Steam (one so far: mine), 5 folds × 5 random splits, and counts how many hidden games each method puts in its top 50. Picking 50 of the 5,667 dealable games at random would find 0.9%.

| Method                                    | Wishlist test<br/>(14 games hidden) | Library test<br/>(69 games hidden) |
| ----------------------------------------- | ----------------------------------: | ---------------------------------: |
| **Recommender (Milestone 4)**             |                           **14.3%** |                          **23.8%** |
| Most popular games (baseline)             |                               14.3% |                              17.1% |
| Milestone 3 seeding (top 10 played, flat) |                                7.1% |                               7.0% |
| Recommender without the popularity prior  |                                7.1% |                              10.4% |
| Recommender without playtime weighting    |                               14.3% |                              19.4% |
| Recommender without the quality nudge     |                               14.3% |                              23.8% |

What it says, honestly:

- **On the library test, the recommender beats popular games by 6.7 points (23.8% against 17.1%, about 40% more found)**, and the Milestone 3 deck by more than 3×. That's the clear margin the roadmap asked for.
- **The wishlist test is a tie.** 3 of the 14 hidden games are rated below Positive, so no method can deal them, and both methods find the same 2 of the remaining 11 (The Witcher 3 and Elden Ring). Eleven games are too few to separate two methods, which is exactly why [0032](../decisions/0032-m4-recommender-in-typescript-weighted-sampling.md) added the library test.
- **Without the popularity prior, the recommender loses to the baseline.** That was the first result, and it's why [0033](../decisions/0033-popularity-prior-and-hidden-gem-slot.md) exists.
- **Playtime weighting earns its place** (23.8% against 19.4%).
- **The quality nudge changes nothing in the top 50** for this profile. It still decides the order _within_ the list, which is what the weighted draw uses. It stays, but it is the first thing to question with more profiles.
- **One profile is one profile.** The prior's exponent (2) was picked on this data, so it's tuned, not proven. More profiles (friends who opt in) are the next step, and the script already loops over every signed-in account.

## Steps

### 1. Pure functions first

`src/lib/recommender/` has no database access except in two files. `types.ts` defines the shapes, `math.ts` holds Wilson, the seeded random generator and the shuffle, `taste.ts` builds $u$, `rank.ts` scores, `deal.ts` builds the hand, and `evaluate.ts` runs the test. Every function takes a `Random` instead of calling `Math.random`, so the tests use `seededRandom(n)` and the same seed always deals the same hand.

### 2. The catalog in memory

`catalog.ts` loads one row per game with its tags packed into two Postgres arrays (`array_agg`). The first version read the 150,000 `game_tags` rows one by one: 6.4 seconds from a laptop. Packed, it's 7,939 rows; Postgres builds them in about 0.1 s, and the rest is network. The copy lives per server instance for 6 hours. A stale copy keeps serving while the new one loads, so only the very first request on a cold instance waits.

### 3. Signals in one query

`signals.ts` reads owned games, the Steam wishlist, swipes and starter picks in one `UNION ALL`, and returns both the signals and the set of games never to deal.

### 4. The deck

`dealCards` (`src/lib/deck/deck.ts`) loads both, deals, then fetches the dealt cards with the same `cardsFor` query as before, through a `VALUES` list that keeps the dealt order. Each card carries its `reason`.

### 5. The reason on the card

`reasonParts` (`src/lib/cards/card.ts`) turns a reason into a lead and the tags. `GameCard` prints it as italic reminder text at the top of the text box, with the tags in bold red. With a reason, the description clamps to 3 lines instead of 4.

### 6. The evaluation and the sample

`scripts/evaluate-recommender.ts` and `scripts/sample-deck.ts` run the same functions as the deck, read-only.

## Code walkthrough

Read in this order:

1. **`src/lib/recommender/types.ts`.** The vocabulary: a game vector, signals, a taste, a reason.
2. **`taste.ts`**, then **`rank.ts`.** The two formulas above, nearly line for line.
3. **`deal.ts`.** `deal` reads top to bottom as the hand: matches, gem, wildcards, fallback. Then `sampleByScore` (Gumbel top-k) and `wildcards`.
4. **`recommender.test.ts`.** The fixture shelf, and a test for each claim in this chapter.
5. **`evaluate.ts`**, then **`scripts/evaluate-recommender.ts`.** Notice how hidden games are removed from _every_ signal: a "want" swipe on a hidden wishlist game would leak the answer.
6. **`catalog.ts`** and **`signals.ts`.** The only two files that talk to Postgres.
7. **`src/lib/deck/deck.ts`.** Everything above, wired together in 30 lines.

## Verify it works

```powershell
pnpm test                # 167 unit tests, 29 of them the recommender's
pnpm eval:recommender    # the evaluation table above (needs .env.local and a signed-in account)
pnpm deck:sample         # one dealt hand with reasons, and the worked example
pnpm e2e                 # 24 browser runs; the deck test checks a reason is printed
pnpm build
```

Then in the browser:

1. As a new guest, pick 3 games you love. Every card in the first deal should print a reason, and 2 or so should read "Something different".
2. Pass on several cards that share a tag. Within a deal or two, that tag stops showing up in "Because you like".
3. Signed in through Steam: the reasons should name tags from the games you play most.

## What can go wrong

All of these happened while building this milestone:

| Symptom                                                              | Cause                                                                                  | Fix                                                                                                                                           |
| -------------------------------------------------------------------- | -------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| The recommender lost to "most popular games"                         | Taste alone treats obscure and famous games alike, while real libraries lean famous    | A popularity prior, plus a hidden-gem slot so rare cards stay in the deck ([0033](../decisions/0033-popularity-prior-and-hidden-gem-slot.md)) |
| Loading the catalog took 6.4 s                                       | 150,000 rows, one per game and tag                                                     | One row per game, tags packed with `array_agg`                                                                                                |
| "Because you like Open World Survival Craft + Sur…"                  | Two long tag names don't fit the card's one line                                       | Name only the stronger tag when both won't fit                                                                                                |
| Wildcards could deal a genre you kept passing on                     | "Untried" was "taste below 5% of your strongest", and a disliked tag is far below that | "Untried" means within 5% _either way_ of zero                                                                                                |
| The Holo share of the deck fell from ~8% (random) to 2.8%, then 1.6% | Matches cluster where you already play; the prior pushes further toward famous games   | The hidden-gem slot draws from Gold and Holo only                                                                                             |

## Interview talking points

- "Games and players are vectors of tags weighted by TF-IDF, and the match is cosine similarity. It's explainable by construction: the dot product is a sum over tags, so the top two terms are the reason printed on the card."
- "My first offline evaluation lost to 'just show popular games'. The recommendations looked right, but tag similarity ignores that people mostly play popular games. Adding a log-popularity prior took the library test from 10% to 24%, against 17% for the baseline."
- "That fix had a cost I measured: Holo pulls, the hidden gems, dropped to under 2% of the deck. So one card in ten is now a hidden gem, ranked without the prior. Accuracy and discovery are separate slots, not one compromise."
- "I evaluate with K-fold hit rate@50, and I strip hidden games from every signal, including swipes, so the test can't leak the answer. I also report where it doesn't win: on a 14-game wishlist it ties, and I say that's too small to tell."
- "The whole catalog fits in memory: 8,000 games × 20 tags. Scoring everything takes milliseconds, so there's no vector database. The same pure functions run in the deck, the unit tests and the evaluation script."
- "The deck draws matches by Gumbel top-k: score over temperature plus Gumbel noise, keep the top 7. It's weighted sampling without replacement in one sort, and seeded in tests."
