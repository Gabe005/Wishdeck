# 0007. Gamer Type uses hand-written archetypes picked by rules

- **Status:** Accepted
- **Date:** 2026-11-30

## Context

The Gamer Type page turns your library and want list into a fun, named identity with an explanation. It should feel personal, be accurate to your actual data, and be worth sharing.

## Options considered

**A. A type computed from your stats, with AI-written flavor text**

- Pros: consistent, and personal text.
- Cons: needs an Anthropic API key and costs a little per profile.

**B. Hand-written archetypes picked by rules (chosen)**

- Pros: free; predictable and fully testable; no API keys; the voice is ours and consistent.
- Cons: everyone with the same type reads the same text, so it's less personal.

**C. Fully AI-generated**

- Pros: always unique.
- Cons: inconsistent results, hard to test, and it can drift away from the actual data.

## Decision

Option B. The weak spot (less personal text) is handled by **templates that fill in your real numbers**.

### How it works

1. **Features.** From the library (by playtime), the Steam wishlist and swipes, compute things like:
   - the tags with the most hours, and their share of total playtime;
   - total hours, library size, and the share of games with less than an hour played (the "backlog ratio");
   - your single most-played game, and its share of all your hours;
   - the solo vs. co-op/multiplayer split;
   - the indie share; median release year; average review score of what you play;
   - from swipes: how picky you are (right-swipe rate) and what you go for that you don't own yet.
2. **Archetypes.** About 15, each with a rule (a condition on the features), a priority, a name, a tagline and template copy. You get the strongest match as your **primary type**, plus one **modifier**: a second, smaller trait.
3. **Copy.** Hand-written, with your stats filled in. For example: _"{topGame} has eaten {topGameHours} hours of your life, and you'd do it again."_

### Draft archetypes (written for real in M5)

| Archetype                  | Rule, roughly                                                 |
| -------------------------- | ------------------------------------------------------------- |
| The Tactician              | Strategy and turn-based tags lead your playtime               |
| The Glutton for Punishment | Souls-like, Difficult or Roguelike tags lead, with high hours |
| The Cozy Homesteader       | Farming, Life Sim or Cozy tags lead                           |
| The Architect              | City Builder, Automation or Base Building lead                |
| The Lore Archaeologist     | Story Rich, RPG or Visual Novel lead                          |
| The Squad Leader           | Most hours go to co-op or multiplayer                         |
| The One-Game Devotee       | Over 60% of all hours in one game                             |
| The Indie Scout            | Mostly indie games with modest review counts                  |
| The Night-Shift Shooter    | FPS and competitive shooters lead                             |
| The Horror Connoisseur     | Horror and Psychological Horror lead                          |
| The Tourist                | No tag leads: you've tried a bit of everything                |

Example modifiers: **Backlog Dragon** (more than half the library never played), **Bargain Hunter** (most want-list games are discounted or free), **Retro Soul** (median release year before 2010), **Contrarian** (you love "Mixed"-rated games).

## Consequences

- The engine is a pure function, `features → type`, so it gets unit tests with sample profiles ("this library must come out as The Architect + Backlog Dragon").
- Writing the copy is real work in M5, and the funnier it is, the better the share card.
- Guests get a _provisional_ type after 30 swipes, based on swipes alone.

## Revisit if

- The text starts to feel repetitive across friends. Then add AI flavor text on top of the same archetype (option A); the rules engine stays as it is.
