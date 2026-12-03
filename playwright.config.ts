import { existsSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

/**
 * Browser tests (pnpm e2e): accessibility scans with axe, and the main flows driven by
 * keyboard and touch-sized screens. They run against the dev server at 127.0.0.1, whose
 * cookies are separate from localhost's, and every test deletes the guest it created.
 */

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

// E2E_BASE_URL runs the suite against another server you started yourself (say, a
// production build: `pnpm build && pnpm start -p 3001`). By default: the dev server.
const BASE_URL = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";

export default defineConfig({
  testDir: "e2e",
  timeout: 90_000,
  expect: { timeout: 20_000 },
  // One at a time: the tests share one dev server and one database.
  workers: 1,
  reporter: [["list"]],
  use: { baseURL: BASE_URL, trace: "retain-on-failure" },
  projects: [
    { name: "phone", use: { ...devices["Pixel 7"] } },
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
  ],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: "pnpm dev",
        url: `${BASE_URL}/api/health`,
        reuseExistingServer: true,
        timeout: 120_000,
      },
});
