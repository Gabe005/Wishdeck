import { describe, expect, it } from "vitest";
import { isStale, PATCH_TTL_MS, REQUIREMENTS_TTL_MS } from "@/lib/details/details";

describe("isStale", () => {
  const now = Date.UTC(2026, 10, 30, 12);
  const hoursAgo = (h: number) => new Date(now - h * 3600_000);

  it("treats never-fetched as stale", () => {
    expect(isStale(null, PATCH_TTL_MS, now)).toBe(true);
  });

  it("refreshes patch dates after a day", () => {
    expect(isStale(hoursAgo(23), PATCH_TTL_MS, now)).toBe(false);
    expect(isStale(hoursAgo(25), PATCH_TTL_MS, now)).toBe(true);
  });

  it("keeps specs for 30 days", () => {
    expect(isStale(hoursAgo(24 * 29), REQUIREMENTS_TTL_MS, now)).toBe(false);
    expect(isStale(hoursAgo(24 * 31), REQUIREMENTS_TTL_MS, now)).toBe(true);
  });
});
