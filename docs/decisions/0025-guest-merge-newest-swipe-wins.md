# 0025. Merging a guest into a Steam account: the newest swipe wins

- **Status:** Accepted
- **Date:** 2026-12-03
- **Supersedes:** the "skip duplicates" merge rule in [0004](0004-accounts-guest-first-steam-optional.md). Guest-first accounts with optional Steam sign-in stand.

## Context

[0004](0004-accounts-guest-first-steam-optional.md) lets anyone swipe as a guest and sign in through Steam later. Signing in can meet three situations:

- **The Steam account is new to Wishdeck.** The guest row simply becomes that account: it gets the `steam_id`. Nothing to merge.
- **There is no guest** (no session cookie). The account is found or created.
- **The Steam account already has data from another device, and this device has a guest.** Both sides may have swiped the same game, sometimes differently. This record is about this case.

0004 said to "skip duplicates", which in practice means the account always wins. Choosing the rule for real exposed the cost of that: your newest opinion can be silently dropped.

## Options considered

**A. Newest swipe wins (chosen)**

- Pros: respects your latest opinion; a game you removed from the binder on one device stays removed; classic last-write-wins sync, easy to explain.
- Cons: an accidental pass made as a guest can replace an older want.

**B. Want wins**

- Pros: nothing you ever wanted is lost.
- Cons: a deliberate pass, or a removal from the binder, on one device can be undone by an old want from the other.

**C. Account wins** (0004's "skip duplicates")

- Pros: the simplest rule.
- Cons: your newest opinion on a game can be silently dropped.

**D. Ask at sign-in**

- Pros: no surprises.
- Cons: a whole conflict screen to design and test for a rare case, at the moment people just want to get back to swiping.

## Decision

Option A, as a pure function, `planMerge` in `src/lib/account/merge.ts`, with unit tests for each rule:

| What                   | Rule                                                                                                                                                                                        |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Swipes                 | Per game, the newer swipe. A tie keeps the account's.                                                                                                                                       |
| Want list              | A game stays wanted only if its winning swipe is a want. If both sides wanted it, the row keeps the **earliest** of each time: first wanted, first sent to Steam, first confirmed on Steam. |
| Starter picks          | The account's own picks win; the guest's are used only if the account has none.                                                                                                             |
| XP                     | The guest's XP is added. Every swipe really happened, the same rule as removing a binder card ([0021](0021-binder-and-per-card-steam-handoff.md)): XP is never taken back.                  |
| Achievements           | Everything either side unlocked, at the earliest time.                                                                                                                                      |
| First-visit onboarding | Done if either side had done it (earliest time).                                                                                                                                            |

`signInWithSteam` (`src/lib/account/sign-in.ts`) reads both sides, applies the plan and deletes the guest row, all in **one transaction**. A failure halfway leaves both untouched. Two sign-ins racing to claim the same new Steam account hit the `steam_id` unique constraint; the loser retries once and finds the account.

Someone signed in as one Steam account who signs in as another is **not** merged: two Steam accounts never mix. The callback replaces the session either way ([0026](0026-steam-openid-hand-rolled-verifier.md)).

## Consequences

- One rule, one sentence: "your latest swipe on a game counts."
- A game swiped on both devices earns its XP twice. That's at most a few points per game and only happens once per device, so it's accepted rather than recomputed.
- The merge rewrites the account's swipes, want list and achievements (delete, then insert) inside the transaction, so they're simple to reason about. It's sized for one person's data (hundreds of rows), not bulk.
- The import screen says "The swipes and binder cards from this device are now part of your account" after a merge, so the change isn't silent.

## Revisit if

- People report wants lost to accidental passes. Then make a want beat a pass in a conflict (option B for that case only).
- Wishdeck syncs continuously between devices (not just at sign-in). Then per-swipe timestamps need a real sync design, not a one-off merge.
