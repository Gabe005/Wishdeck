import { existsSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

/**
 * Browser tests (pnpm e2e): accessibility scans with axe, and the main flows driven by
 * keyboard and touch-sized screens. They run against the dev server at 127.0.0.1, whose
 * cookies are separate from localhost's, and every test deletes the guest it created.
 *
 * Which server the tests drive:
 * - E2E_BASE_URL: one you started yourself, at that address.
 * - a production build, built and started here on port 3100: `pnpm e2e:speed` (through
 *   playwright.speed.config.ts) or E2E_PRODUCTION=1. The speed test runs only against one,
 *   because the dev server compiles each page on its first visit.
 * - otherwise: the dev server.
 */

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

export function makeConfig({ production }: { production: boolean }) {
  // Read by the tests (e2e/speed.spec.ts); workers inherit it.
  if (production) process.env.E2E_PRODUCTION = "1";
  const baseURL =
    process.env.E2E_BASE_URL || (production ? "http://127.0.0.1:3100" : "http://127.0.0.1:3000");

  return defineConfig({
    testDir: "e2e",
    timeout: 90_000,
    expect: { timeout: 20_000 },
    // One at a time: the tests share one server and one database.
    workers: 1,
    reporter: [["list"]],
    use: { baseURL, trace: "retain-on-failure" },
    projects: [
      { name: "phone", use: { ...devices["Pixel 7"] } },
      { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    ],
    webServer: process.env.E2E_BASE_URL
      ? undefined
      : {
          command: production ? "pnpm build && pnpm start -p 3100" : "pnpm dev",
          url: `${baseURL}/api/health`,
          reuseExistingServer: !production,
          timeout: production ? 300_000 : 120_000,
          // A production build accepts Steam logins only at APP_ORIGIN (ADR 0026); the dev
          // server allows its own loopback address without it.
          env: production ? { APP_ORIGIN: baseURL } : undefined,
        },
  });
}

export default makeConfig({ production: Boolean(process.env.E2E_PRODUCTION) });
