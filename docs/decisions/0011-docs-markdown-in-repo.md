# 0011. Documentation lives as Markdown in the repo

- **Status:** Accepted
- **Date:** 2026-11-30

## Context

The docs serve two jobs: teaching the owner how the system works and how to build it step by step, and showing reviewers the thinking behind it. They need to stay accurate as the code changes.

## Options considered

**A. Markdown in the repo (chosen)**

- Pros: lives next to the code and changes in the same commits; GitHub displays it nicely, Mermaid diagrams included; nothing to set up.
- Cons: plainer to browse than a docs website.

**B. Markdown plus a docs website (Astro Starlight)**

- Pros: polished, searchable, and linkable from a resume.
- Cons: one more thing to build and deploy. It can be added at any time from the same files.

## Decision

Option A. The layout:

```
docs/
├─ README.md          index + reading order
├─ roadmap.md         milestones and "done when" checks
├─ architecture.md    system diagram, flows, data model, code layout
├─ steam-api.md       every Steam endpoint, its limits and gotchas
├─ design.md          design system (from M2)
├─ code-tour.md       where things live, and one request traced end to end (from M2)
├─ glossary.md        terms like OpenID, IDF, cosine similarity, idempotent
├─ lessons.md         what was hard, what we'd do differently (M6)
├─ decisions/         one ADR per decision
└─ build-guide/       one chapter per milestone
```

Every build-guide chapter uses this template:

```
# NN. Title
## Goal                    what exists at the end that didn't before
## Concepts you need       short explanations, with links for depth
## Steps                   numbered; each names the command or file it touches
## Code walkthrough        the important files, in reading order, and why they look that way
## Verify it works         exact commands/clicks, and what you should see
## What can go wrong       real errors we hit, and how they were fixed
## Interview talking points  3–5 things you could say about this part
```

## Consequences

- A milestone isn't done until its chapter is written ([0010](0010-process-milestones-with-checkpoints.md)).
- Diagrams are text, so they're reviewed in pull requests like code.

## Revisit if

- You want a docs site for the resume. Starlight can read these exact files.
