import { describe, expect, it } from "vitest";
import {
  IMPORT_MAX_AGE_MS,
  importIsStale,
  inCooldown,
  REFRESH_COOLDOWN_MS,
} from "@/lib/account/import";

// The database side of the import is exercised by the browser tests (e2e/sign-in.spec.ts),
// which apply a recorded snapshot to a throwaway account. These are its clock rules.

const NOW = new Date("2026-12-03T18:00:00Z");
const ago = (ms: number) => new Date(NOW.getTime() - ms);

describe("importIsStale", () => {
  it("re-imports when there was never an import, or the last is over a day old", () => {
    expect(importIsStale(null, NOW)).toBe(true);
    expect(importIsStale(ago(IMPORT_MAX_AGE_MS + 1000), NOW)).toBe(true);
    expect(importIsStale(ago(IMPORT_MAX_AGE_MS - 1000), NOW)).toBe(false);
  });
});

describe("inCooldown", () => {
  it("refuses a refresh within a minute of the last import", () => {
    expect(inCooldown(null, NOW)).toBe(false);
    expect(inCooldown(ago(REFRESH_COOLDOWN_MS - 1000), NOW)).toBe(true);
    expect(inCooldown(ago(REFRESH_COOLDOWN_MS + 1000), NOW)).toBe(false);
  });
});
