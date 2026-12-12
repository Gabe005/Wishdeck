# 0006. Recommend with tag vectors that learn from swipes

- **Status:** Accepted. Built in Milestone 4 as [0032](0032-m4-recommender-in-typescript-weighted-sampling.md) describes; [0033](0033-popularity-prior-and-hidden-gem-slot.md) adds a popularity prior to the score and a hidden-gem card to each hand.
- **Date:** 2026-11-30

## Context

We need to rank about 15k games for one person, quickly, using their library (with playtime), their Steam wishlist and their swipes. It has to work for guests with almost no data, keep improving as they swipe, and be **explainable**, both on the card ("why this game?") and in an interview.

## Options considered

**A. Tag-based scoring that learns from swipes (chosen)**

- Pros: explainable ("because you like Roguelike + Co-op"); cheap (no external APIs); fast enough to compute per request; easy to test and document.
- Cons: misses qualities that tags can't express ("feel", art style, writing quality).

**B. Embeddings + vector search**

- Pros: captures a game's "feel" from its description; AI is a popular resume skill.
- Cons: an embedding API cost for the whole catalog; much harder to explain why a game was picked.

**C. Hybrid: tags + embeddings + an adaptive exploration rate (a bandit algorithm)**

- Pros: the best recommendations and the strongest story.
- Cons: the most moving parts and the most tuning. Option A can grow into this later.

**D. Collaborative filtering ("players like you also liked")**

- Pros: the classic approach, very strong at scale.
- Cons: needs many users' data, and a new app has none (the "cold start" problem).

## Decision

Option A. In plain words: **describe every game by its tags, describe you by the tags of what you play and like, and show the games most like you, weighted towards ones that are actually good.**

### 1. Game vectors

Each game has up to 20 user tags with vote counts (from SteamSpy). A tag's weight in a game is how strongly players voted for it, times how _distinctive_ the tag is:

$$w_{g,t} = \frac{\text{votes}_{g,t}}{\max_{t'} \text{votes}_{g,t'}} \times \text{idf}(t), \qquad \text{idf}(t) = \ln \frac{N}{n_t}$$

where $N$ is the number of games in the catalog and $n_t$ the number of games carrying tag $t$. IDF ("inverse document frequency") stops tags everyone has ("Singleplayer", "Indie") from swamping specific ones ("Deckbuilding", "Immersive Sim"). Each vector is then scaled to length 1.

### 2. Your taste vector

$$u = \sum_{\text{owned}} \ln(1 + h_i)\, g_i \;+\; \sum_{\text{Steam wishlist}} 1.0\, g_i \;+\; \sum_{\text{right swipes}} 1.5\, g_i \;-\; \sum_{\text{left swipes}} 0.75\, g_i \;+\; \sum_{\text{onboarding tags}} 1.0\, e_t$$

- $h_i$ is hours played. The logarithm means 500 hours counts more than 5, but not 100× more. A game you own and never played counts for nothing ($\ln 1 = 0$), because buying it in a bundle says little about your taste.
- A left swipe counts less than a right swipe: "not now" is weaker evidence than "I want this".
- $e_t$ is a vector containing just tag $t$.
- **All these weights are starting guesses.** M4 tunes them with the evaluation below.

### 3. Scoring

$$\text{score}(g) = \cos(u, g) \times (0.6 + 0.4\, q_g)$$

- $\cos(u, g)$ measures how closely the game's tags line up with yours (1 = identical direction, 0 = nothing in common).
- $q_g$ is the review quality: the **Wilson lower bound** of the share of positive reviews. That's the share we can be 95% sure of given how many reviews there are, so a game with 3 out of 3 positive doesn't beat one with 48,000 out of 50,000. Quality _nudges_ the ranking but never overrides taste.
- Games you own, already swiped, or already want are excluded.

### 4. Wildcards

Each 10-card deck holds 8 top-ranked games and 2 **wildcards**: well-reviewed games with tags you haven't tried. Without them the deck shrinks into a bubble of the same three genres, and how you swipe on wildcards is exactly how the deck discovers new tastes.

### 5. The reason chip

The two tags contributing most to $u \cdot g$ become the chip on the card: _"Because you like Roguelike + Co-op"_. Wildcards say _"Something different: Cozy + Farming"_.

### 6. Measuring it (offline evaluation)

Take a real public profile (yours, or friends who opt in), hide 20% of the Steam wishlist, build the taste vector from everything else, and check how many hidden games land in the top 50 (**hit rate@50**). We compare against a "most popular games" baseline, and record both numbers in the build guide.

## Consequences

- The math fits in memory: about 15k games × 20 tags is a few hundred thousand numbers. The server scores the whole catalog in milliseconds, with no vector database.
- Every recommendation can explain itself, which makes it easy to debug and to trust.
- Taste vectors update with each swipe: one small addition, no retraining.

## Revisit if

- Decks feel samey even with wildcards. Add embeddings as a second score (option C); Neon's `pgvector` is already available. New ADR.
- Wishdeck gains enough users to make collaborative filtering worthwhile.
