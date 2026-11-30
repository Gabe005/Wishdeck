# 0013. Connect with node-postgres + Vercel's attachDatabasePool, not Neon's serverless driver

- **Status:** Accepted
- **Date:** 2026-11-30
- **Supersedes:** the "Database access" row of [0002](0002-stack-nextjs-typescript.md#supporting-choices)

## Context

ADR 0002 planned "Drizzle ORM + Neon's serverless driver" (`@neondatabase/serverless`), the usual pick a few years ago for serverless functions that couldn't keep connections open. While setting up the database in Milestone 0, Neon's own current guidance (the `neon-postgres` agent skill installed by `neon init`) said otherwise for apps hosted on Vercel.

## Options considered

**A. node-postgres (`pg`) with a connection pool + `attachDatabasePool` from `@vercel/functions` (chosen)**

- Pros: Neon's recommendation for Vercel; Vercel's Fluid compute reuses a function instance across many requests, so a normal connection pool pays off; `attachDatabasePool` keeps the instance alive just long enough to close idle connections cleanly; `pg` is the most widely used Postgres driver in Node, and the same code runs unchanged locally, on Vercel, and in the ingestion scripts (M1).
- Cons: one extra package (`@vercel/functions`), which is Vercel-specific (but a no-op elsewhere).

**B. `@neondatabase/serverless` (HTTP or WebSocket)**

- Pros: no connection setup per query over HTTP; works in edge runtimes.
- Cons: Neon now recommends it for edge and short-lived serverless platforms (e.g. Netlify), not Vercel; HTTP mode can't run interactive transactions.

## Decision

Option A. The app uses the **pooled** connection string (`DATABASE_URL`, hostname ends in `-pooler`). Schema migrations (from M1) use the **direct** one (`DATABASE_URL_UNPOOLED`), because Neon's pooler (PgBouncer in transaction mode) can break session-level operations that migration tools rely on.

## Consequences

- `src/lib/db/index.ts` creates one `pg.Pool` per server instance, on first use, so builds never need database credentials.
- Measured locally (far from the Neon region): opening the first connection took about 1.8 s; after that, each query was one round trip (about 250 ms from this PC). On Vercel, which runs in the same region as the database, that round trip is a few milliseconds.

## Revisit if

- Any route moves to the edge runtime, which can't open TCP connections. That route would use option B.
