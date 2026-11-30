# 0002. Build full-stack in Next.js + TypeScript

- **Status:** Accepted. The "Database access" row is superseded by [0013](0013-db-driver-node-postgres.md).
- **Date:** 2026-11-30

## Context

We need a UI with smooth gestures, and a server that hides the Steam API key, handles login, records swipes and runs the recommender. There's one developer, and the project should show skills employers look for.

## Options considered

**A. Next.js + TypeScript, full-stack in one repo (chosen)**

- Pros: one language from database to button; server code (API routes, server components) keeps secrets off the client; one-command deploys to Vercel; React + TypeScript is the most in-demand combination on resumes.
- Cons: Next's split between server and client components takes some learning; heavy ML in JavaScript is limited (our tag-vector recommender doesn't need it).

**B. React (Vite) + a Python FastAPI backend**

- Pros: Python is the natural home for recommender work (pandas, scikit-learn); it shows you can work in two languages.
- Cons: two apps to deploy and keep in sync; cross-origin requests (CORS) and auth across two services; twice the setup docs.

**C. SvelteKit + TypeScript**

- Pros: less boilerplate, excellent built-in animation, and it stands out.
- Cons: a smaller ecosystem and job market than React, and fewer ready-made gesture libraries.

## Decision

Next.js (App Router) with TypeScript in strict mode, deployed to Vercel.

### Supporting choices

These are sensible defaults rather than big decisions. Each can be swapped before Milestone 0 if you prefer another.

| Concern              | Choice                                                  | Why                                                                                   | Main alternative                |
| -------------------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------- | ------------------------------- |
| Styling              | Tailwind CSS v4 + our own design tokens (CSS variables) | Fast iteration; the tokens keep the look ours instead of "default Tailwind"           | CSS Modules                     |
| Gestures + animation | Motion (formerly Framer Motion)                         | Drag, springs and exit animations are exactly what a swipe deck needs                 | `@use-gesture` + `react-spring` |
| Database access      | Drizzle ORM + Neon's serverless driver                  | Reads like SQL, fully typed, lightweight; migrations are plain SQL files you can read | Prisma                          |
| Validation           | Zod                                                     | Steam's responses are undocumented, so we check them where they enter our code        | Valibot                         |
| Unit tests           | Vitest                                                  | Fast, works with TypeScript and ES modules out of the box                             | Jest                            |
| End-to-end tests     | Playwright                                              | Can test touch gestures and multiple browsers                                         | Cypress                         |
| Package manager      | pnpm                                                    | Fast, strict about dependencies                                                       | npm                             |

## Consequences

- One `package.json`, one deploy, one language to learn deeply.
- Logic that doesn't need React (`src/lib/`) stays framework-free, so the ingestion script and the tests can use it directly ([architecture](../architecture.md#planned-code-layout)).
- If the recommender ever outgrows TypeScript, it can become a separate Python service without the UI changing.

## Revisit if

- The recommender needs real ML training: it would move to a Python service, recorded as a new ADR.
