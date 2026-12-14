import { devices } from "@playwright/test";
import { makeConfig } from "./playwright.config";

/**
 * `pnpm readme:media`: the README's screenshots and demo GIF, made by media/readme.spec.ts
 * on a local production build, on a phone. Re-run it whenever the UI changes.
 */
const base = makeConfig({ production: true });

const config = {
  ...base,
  testDir: "media",
  timeout: 180_000,
  projects: [{ name: "phone", use: { ...devices["Pixel 7"] } }],
};

export default config;
