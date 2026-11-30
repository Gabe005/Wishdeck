# 00. Project setup

> Milestone 0 · [Roadmap](../roadmap.md#m0-project-setup)

## Goal

At the end of this chapter there's an app that does almost nothing yet, but every part of the pipeline under it is real:

- a Next.js + TypeScript app with a status page that checks the database;
- a `GET /api/health` endpoint returning `200` when the database is reachable;
- a Neon Postgres database, reached through Drizzle ORM;
- code-quality tools (lint, formatting, type-checking, unit tests) that also run in CI on every push;
- environment variables validated in one place, with secrets kept out of git and out of the browser.

Every later milestone builds on this, so it's worth understanding each piece.

## Concepts you need

**Next.js App Router.** Each folder under `src/app/` is a URL. A `page.tsx` file renders HTML for that URL; a `route.ts` file is an API endpoint (a "route handler") answering HTTP methods like `GET`. Components are **server components** by default: they run on the server, so they can read secrets and query the database, and only their HTML reaches the browser.

**Cache Components and partial prerendering.** This version of Next.js (16) has Cache Components turned on in `next.config.ts`. During `next build`, Next tries to _prerender_ every page and every `GET` handler, running it once and saving the result as static HTML. That's great for speed, but wrong for anything that must be live, like a health check. Calling `await connection()` (from `next/server`) tells Next "this needs a real request; don't run it at build time". On the home page we wrap the live part in `<Suspense>`. The rest of the page is prerendered, and the database status streams in at request time. The build output marks this as `◐ Partial Prerender`.

**Environment variables and secrets.** Secrets (database password, API keys) live in `.env.local`, which git ignores. Next.js loads it automatically. Only variables whose names start with `NEXT_PUBLIC_` are ever sent to the browser, and we have none. `src/lib/env.ts` validates every variable with Zod, so a missing value fails with a clear "here's how to fix it" message instead of a cryptic error deep inside a query.

**Postgres, Neon, pooled vs direct.** Postgres is the database. Neon hosts it "serverlessly": the compute sleeps when idle (free) and wakes on the first query, which can add a short delay. Neon gives you two connection strings for the same database:

- `DATABASE_URL` is **pooled** (the hostname contains `-pooler`). It goes through PgBouncer, which shares a few real connections among many clients. The app uses this one.
- `DATABASE_URL_UNPOOLED` is **direct**. Schema migrations use this one (from Milestone 1), because the pooler can break the session-level features migration tools rely on.

**Connection pools.** Opening a Postgres connection takes several network round trips (TCP, TLS, authentication). A pool (`pg.Pool`) keeps connections open and lends one out per query, so only the first query pays that cost. On Vercel, `attachDatabasePool` keeps a function alive just long enough to close idle connections cleanly. See [ADR 0013](../decisions/0013-db-driver-node-postgres.md) for why we use `pg` rather than Neon's serverless driver.

**Drizzle ORM.** A thin, typed layer over SQL. In Milestone 1 it will define our tables in TypeScript and generate migrations. For now it runs one query: `select 1`.

**Lint vs. format vs. typecheck vs. test.** These are four different safety nets:

| Tool       | Catches                                                                              | Command                             |
| ---------- | ------------------------------------------------------------------------------------ | ----------------------------------- |
| ESLint     | Likely bugs and React mistakes (e.g. hooks used wrong)                               | `pnpm lint`                         |
| Prettier   | Formatting only (spacing, quotes, wrapping), so code reviews never argue about style | `pnpm format` / `pnpm format:check` |
| TypeScript | Type errors: wrong arguments, possibly-undefined values                              | `pnpm typecheck`                    |
| Vitest     | Logic errors, checked against examples you write                                     | `pnpm test`                         |

**CI (continuous integration).** A GitHub Actions workflow runs all four, plus a production build, on a fresh Linux machine for every push and pull request. "It works on my machine" stops being an argument.

**Lockfile.** `pnpm-lock.yaml` records the exact version of every package installed. CI installs with `--frozen-lockfile`, so it fails rather than quietly installing different versions from the ones you tested.

## Steps

Commands are for PowerShell on Windows; they're the same in a macOS/Linux shell.

### 1. Check the tools

```powershell
node -v      # v24 or newer
pnpm -v      # 10.x
git --version
```

If pnpm is missing: `npm install -g pnpm`.

### 2. Connect git to GitHub

The repo was created on GitHub first (with a one-line README), so the local folder joins it:

```powershell
git init -b main
git remote add origin https://github.com/Gabe005/Wishdeck.git
git fetch origin
git reset origin/main      # adopt GitHub's history without touching local files
```

A `.gitattributes` file containing `* text=auto eol=lf` makes every text file use LF line endings, even on Windows. Without it, Windows checkouts get CRLF, and Prettier in CI (on Linux) would flag every file.

### 3. Generate the Next.js app

`create-next-app` refuses to run in a folder that already has files (our README and `docs/`), so the app is generated in a scratch folder and copied in:

```powershell
npx create-next-app@latest wishdeck --ts --tailwind --eslint --app --src-dir --import-alias "@/*" --use-pnpm --disable-git --no-agent-feedback --skip-install --yes
```

Then copy everything except its README into the project, and run `pnpm install`. The generated `AGENTS.md` tells coding agents to read the docs bundled with the installed Next.js version (`node_modules/next/dist/docs/`), since this version differs from older ones they may have learned.

### 4. Add formatting and tests

```powershell
pnpm add zod
pnpm add -D prettier prettier-plugin-tailwindcss eslint-config-prettier vitest @types/node@^24
```

- `.prettierrc.json`: house style (double quotes, trailing commas, 100-character lines). The Tailwind plugin sorts class names into a consistent order.
- `eslint.config.mjs`: Next's recommended rules, with `eslint-config-prettier` **last** so ESLint never complains about formatting.
- `vitest.config.mts`: the `.mts` extension marks it as an ES module. With `.ts`, Vite warns that ESM syntax is being loaded as CommonJS.
- Scripts in `package.json`: `lint`, `format`, `format:check`, `typecheck`, `test`, `test:watch`.

### 5. Validate environment variables

`src/lib/env.ts` holds a Zod schema with `parseServerEnv()` (pure and testable) and `getServerEnv()` (validates `process.env` once, then caches it). `src/lib/env.test.ts` checks four cases. `.env.example` documents every variable and is committed; `.gitignore` ignores `.env*` except that one file.

### 6. Add CI

`.github/workflows/ci.yml`: checkout → install pnpm (version taken from `package.json`'s `packageManager` field) → Node 24 → `pnpm install --frozen-lockfile` → lint → format check → typecheck → test → build. The build needs no secrets, so CI has none.

### 7. Set up Neon

In the Neon console: create the project ("Wishdeck", region **AWS US East 1**, the same area as Vercel's default region), with only **Postgres** enabled. Then in the project folder:

```powershell
npm install -g neon@latest
neon login
neon init -y --org-id <your-org-id> --project-id <your-project-id> --branch production --services postgres --skill neon-postgres --agent claude-code --package-manager pnpm
neon deploy
```

- `neon login` opens a browser sign-in. If no browser appears, open the **Auth Url** it prints.
- `neon init` links the folder to the project. It writes `neon.ts` (your database settings as code), installs Neon's `neon-postgres` guidance for Claude Code into `.claude/skills/` (pinned in `skills-lock.json`), and pulls the connection strings into `.env.local`.
  - The extra `--skill`/`--agent` flags matter: plain `neon init -y` installs Neon's whole plugin into Claude Code globally, and we only wanted the Postgres guidance in this project.
- `neon config plan` previews changes; `neon deploy` applies `neon.ts` to the branch and pulls the variables again.

`@neon/config` and `@neon/env` are used only by the CLI and `neon.ts`, so they're dev dependencies.

### 8. Connect from the app

```powershell
pnpm add pg drizzle-orm @vercel/functions
pnpm add -D @types/pg
```

- `src/lib/db/index.ts`: `getDb()` creates the pool on first use, attaches it for Vercel, and wraps it in Drizzle.
- `src/lib/db/health.ts`: `checkDatabase()` runs `select 1` and times it. It never throws; errors go to the server log.

### 9. Health route and status page

- `src/app/api/health/route.ts`: `GET` → `await connection()` → `checkDatabase()` → `200 {status:"ok"}` or `503`.
- `src/app/page.tsx`: a prerendered shell, with `<DatabaseStatus />` streamed in inside `<Suspense>`.

## Code walkthrough

Read in this order:

1. **`src/lib/env.ts`**: the gatekeeper for configuration. Note the `preprocess` on `STEAM_API_KEY`: an empty `STEAM_API_KEY=` copied from `.env.example` counts as "not set" instead of failing validation.
2. **`src/lib/db/index.ts`**: why the pool is lazy (builds never need credentials) and why it uses the pooled URL.
3. **`src/lib/db/health.ts`**: the `DatabaseCheck` return type is a _discriminated union_ (`{ ok: true, latencyMs } | { ok: false }`). TypeScript forces callers to check `ok` before reading `latencyMs`.
4. **`src/app/api/health/route.ts`**: `connection()`, and why the error response leaks no details.
5. **`src/app/page.tsx`**: static shell plus a streamed `Suspense` hole.
6. **`.github/workflows/ci.yml`**: each step has a comment explaining it.

## Verify it works

```powershell
pnpm lint; pnpm format:check; pnpm typecheck; pnpm test
pnpm build
pnpm start
```

Expected:

- 4 tests pass.
- The build prints `◐ /` (partial prerender) and `ƒ /api/health` (dynamic). It also succeeds with `.env.local` temporarily renamed, proving CI needs no secrets.
- With `pnpm start` running, <http://localhost:3000/api/health> returns `{"status":"ok","database":"reachable","latencyMs":…}` with HTTP 200, and the home page shows `Database reachable · … ms`.

Results recorded during Milestone 0 (from a PC far from the Neon region):

| Request                    | Result                                                             |
| -------------------------- | ------------------------------------------------------------------ |
| Page, first database query | reachable · 1,827 ms (opening the connection: several round trips) |
| Page, next queries         | reachable · 252–255 ms (one round trip, pool reused)               |
| `/api/health`, warm        | HTTP 200, `latencyMs` 250–254                                      |

On Vercel, which runs in the same region as the database, a round trip is a few milliseconds.

## Deploy to Vercel (your steps)

1. On vercel.com: **Add New → Project → import `Gabe005/Wishdeck`**. The repo's `vercel.json` pins the framework to Next.js and resets the build, install and output settings to auto-detect. Whatever Vercel guesses on import, every deploy builds as Next.js. (Vercel guesses the framework once, from the default branch's files at import time. Our `main` held only docs then, so it guessed "Other": see the table below.)
2. Before the first deploy, open **Environment Variables** and add `DATABASE_URL`, copied from your `.env.local`, for Production and Preview.
3. Deploy. Then open `https://<your-project>.vercel.app/api/health` and look for `"status":"ok"`.

After this, every push to `main` deploys to production, and every pull request gets its own preview URL.

## What can go wrong

These all happened during this milestone:

| Symptom                                                                            | Cause                                                                                                                                | Fix                                                                                                                                                                                                                                                                       |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `git push` → `Invalid username or token. Password authentication is not supported` | Git Credential Manager had an old or invalid GitHub login saved                                                                      | Remove the stale login with `git credential-manager github logout Gabe005`, then `git push` again: GCM opens a browser sign-in.                                                                                                                                           |
| `create-next-app` won't run in the project folder                                  | The folder already had files                                                                                                         | Generate in an empty folder and copy the files in                                                                                                                                                                                                                         |
| Vite warning: "ESM syntax in a file loaded as CommonJS"                            | `vitest.config.ts` in a package without `"type": "module"`                                                                           | Rename it to `vitest.config.mts`                                                                                                                                                                                                                                          |
| `tsc` errors about `LayoutProps` not existing                                      | Next generates route types; plain `tsc` runs before they exist                                                                       | `typecheck` runs `next typegen` first                                                                                                                                                                                                                                     |
| `neon login` "Authentication timed out after 10 minutes"                           | The browser sign-in was never completed                                                                                              | Run it in a terminal you can see and open the **Auth Url** yourself                                                                                                                                                                                                       |
| A `GET` handler returns stale data in production                                   | With Cache Components, Next prerendered it at build time                                                                             | Call `await connection()` at the top                                                                                                                                                                                                                                      |
| The first database query takes about 2 s                                           | Opening a connection takes several round trips; Neon may also be waking from sleep                                                   | Expected. The pool makes later queries a single round trip                                                                                                                                                                                                                |
| Vercel: `No Output Directory named "public" found after the Build completed`       | The project was imported while `main` had no app yet, so Vercel chose the "Other" preset (a static site whose files go in `public/`) | Changing the preset in Vercel's dashboard wasn't enough here: the deploy still failed, likely because an output-directory override was left on. `vercel.json` with `"framework": "nextjs"` and `"outputDirectory": null` (auto-detect) fixes it in code, for every deploy |

## Interview talking points

- "The health check is built so it **can't be prerendered**. With Next 16's Cache Components, a `GET` handler can be frozen at build time, so I call `connection()` to force request-time execution. The home page uses partial prerendering: a static shell, with the live database status streamed in through Suspense."
- "I followed Neon's current guidance for Vercel rather than old tutorials: `node-postgres` with a pool and Vercel's `attachDatabasePool`, the pooled URL for app traffic, and the direct URL for migrations. I wrote the change up as an ADR that supersedes part of an earlier one."
- "The database client is created lazily, so the build and CI need **zero secrets**. I proved that by building with the env file removed."
- "Configuration fails fast: one Zod schema validates every environment variable, with error messages that say how to fix the problem, and it's unit-tested."
- "CI runs lint, formatting, type-check, tests and a production build on every push, with a frozen lockfile so CI installs exactly what I tested."
