# 0010. Build in milestones with a review checkpoint after each

- **Status:** Accepted
- **Date:** 2026-11-30

## Context

This is a portfolio project. Its owner has to understand every part of it well enough to explain it in an interview, not just have it working.

## Options considered

**A. Milestones with checkpoints (chosen)**

- Pros: you understand each piece before the next one is built on top of it; easy to change course; the git history reads like the roadmap.
- Cons: takes longer on the calendar.

**B. Build it all, then walk through it**

- Pros: the fastest route to a working app.
- Cons: a large codebase to take in at once; harder to explain in interviews.

**C. You code, I guide**

- Pros: the deepest learning.
- Cons: much slower.

## Decision

Option A, with this loop for every milestone in the [roadmap](../roadmap.md):

1. **Kickoff.** Restate the milestone's goal and its "done when" checks; adjust if needed.
2. **Build** on a branch named after the milestone (e.g. `m1-steam-catalog`), in small commits.
3. **Write the docs chapter alongside the code**, not afterwards.
4. **Checkpoint.** You run it using the chapter's "Verify it works" steps, read the chapter, and ask questions until it makes sense.
5. **Merge** into `main` with a pull request, which deploys automatically.
6. **Retro.** Anything to change in the roadmap? If a decision changes, write a new ADR.

Commit messages follow Conventional Commits (`feat:`, `fix:`, `docs:`, `test:`, `chore:`), so the history is easy to scan.

## Consequences

- Each milestone must be demoable on its own, which keeps the scope honest.
- One pull request per milestone gives reviewers a clean, readable history on GitHub.

## Revisit if

- A milestone grows too large to review in one sitting: split it.
