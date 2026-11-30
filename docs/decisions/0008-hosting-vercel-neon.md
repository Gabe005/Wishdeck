# 0008. Host on Vercel + Neon Postgres, ingest on GitHub Actions

- **Status:** Accepted
- **Date:** 2026-11-30

## Context

A portfolio app should cost nothing to keep running, deploy on every push, and stay up for years with no babysitting. We need a host for a Next.js app, a Postgres database, and somewhere for a long-running nightly job.

## Options considered

**A. Vercel + Neon Postgres (chosen)**

- Pros: free tiers; a preview deploy for every push; made by the Next.js team; Neon is serverless Postgres with `pgvector` available if we ever need it.
- Cons: Vercel functions have time limits, so the ingestion job can't run there.

**B. Vercel + Supabase**

- Pros: Postgres plus a nice dashboard and file storage.
- Cons: its built-in auth has no Steam login, so we'd mostly use it as a database; free projects pause after a week of inactivity, so a recruiter's first visit could hit a paused database.

**C. Railway or Fly.io**

- Pros: the app, database and cron jobs on one host, with no serverless time limits.
- Cons: a small monthly cost after the trial credits; more ops to manage.

## Decision

- **Vercel** (Hobby plan, meant for personal non-commercial projects like this one) hosts the Next.js app.
- **Neon** (free tier) hosts Postgres. Its free storage is far more than about 15k games need.
- **GitHub Actions** runs the nightly ingestion (`pnpm ingest`) on a schedule, with `DATABASE_URL` and `STEAM_API_KEY` stored as encrypted repository secrets.

## Consequences

- **Cold starts:** Neon's free compute sleeps when idle, so the first query after a quiet period adds a short delay. Prefetching the deck hides it on all but the very first load.
- **Scheduled workflows go to sleep:** GitHub disables scheduled workflows in a public repo after 60 days with no repository activity. The nightly job checks for this and the docs say how to re-enable it, or a monthly commit keeps it awake.
- Preview deploys can point at a separate Neon branch, so test data never touches production. We'll set this up if it proves useful.

## Revisit if

- The free tiers stop being free, or the app outgrows them (a good problem). Moving to option C is mostly a change of environment variables, since nothing in the code depends on Vercel.
