# Wishdeck docs

These docs have two readers. One is **you**, building and maintaining the app. The other is **anyone reviewing it as a portfolio project**. Each page tries to explain what exists, how it works, _and why it was built that way_.

## Reading order

1. [Roadmap](roadmap.md): the milestones, what each one delivers, and how we know it's done.
2. [Architecture](architecture.md): the moving parts and how data flows between them.
3. [Steam data sources](steam-api.md): every Steam endpoint we use, what it returns, and its limits and gotchas.
4. [Decision records](decisions/README.md): each big choice, the options we weighed (with pros and cons), and why we picked one.
5. [Design system](design.md): colors with their contrast, type, card anatomy, motion values, sounds and accessibility rules.
6. [Code tour](code-tour.md): where everything lives, and the path one swipe takes through the code.
7. **Build guide** (`build-guide/`): one chapter per milestone, written while that milestone is built. It gives the steps, a walkthrough of the code, how to check it works, and what can go wrong.
   - [00. Project setup](build-guide/00-setup.md)
   - [01. The Steam catalog](build-guide/01-steam-catalog.md)
   - [02. The swipe deck](build-guide/02-swipe-deck.md)
   - [03. Sign in through Steam](build-guide/03-steam-sign-in.md)
   - [04. The recommender](build-guide/04-recommender.md)
   - [05. Gamer Type](build-guide/05-gamer-type.md)
   - [06. Polish and launch](build-guide/06-polish-and-launch.md)

## What exists now, and what comes later

| Doc                          | Status                                                                  |
| ---------------------------- | ----------------------------------------------------------------------- |
| Roadmap                      | Written                                                                 |
| Architecture                 | M0–M5 parts built and current; M6 (polish and launch) is still the plan |
| Steam data sources           | Catalog and store-page endpoints verified; player endpoints in M3       |
| Decision records 0001–0036   | Written                                                                 |
| Build guide chapters         | 00 to 06; 06 grows with the second M6 pull request                      |
| Design system (`design.md`)  | Written in Milestone 2                                                  |
| Code tour                    | Started: covers M0–M2; finished in Milestone 6                          |
| Glossary and lessons learned | Grow over time; finished in Milestone 6                                 |

## Conventions

- **Diagrams** are Mermaid code blocks. GitHub draws them automatically, and they're plain text, so they change in the same commit as the code they describe.
- **Math** (in the recommender docs) uses GitHub's `$...$` LaTeX syntax, and every formula comes with a plain-English explanation.
- **Build-guide chapters** all use the same layout: Goal → Concepts you need → Steps → Code walkthrough → Verify it works → What can go wrong → Interview talking points.
- **Decisions are never rewritten.** If we change our minds, a new decision record supersedes the old one. That way the history shows how the project's thinking changed.
