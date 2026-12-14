import { describe, expect, it } from "vitest";
import {
  clientIp,
  isSlowDown,
  keySource,
  PRUNE_ONE_IN,
  RULES,
  shouldPrune,
  verdict,
  waitInWords,
  windowStart,
} from "./rules";
import { hashKey } from "./store";

const minute = { limit: 3, windowSeconds: 60 };

describe("windowStart", () => {
  it("rounds down to the start of the window", () => {
    expect(windowStart(new Date("2026-12-14T10:05:42.500Z"), 60)).toEqual(
      new Date("2026-12-14T10:05:00.000Z"),
    );
    expect(windowStart(new Date("2026-12-14T10:07:00.000Z"), 600)).toEqual(
      new Date("2026-12-14T10:00:00.000Z"),
    );
  });

  it("puts every moment of one window in the same window", () => {
    const a = windowStart(new Date("2026-12-14T10:05:00.000Z"), 60);
    const b = windowStart(new Date("2026-12-14T10:05:59.999Z"), 60);
    expect(a).toEqual(b);
  });
});

describe("verdict", () => {
  const start = new Date("2026-12-14T10:05:00.000Z");

  it("allows hits up to the limit", () => {
    for (const hits of [1, 2, 3]) {
      expect(verdict(minute, hits, start, new Date("2026-12-14T10:05:10Z"))).toBeNull();
    }
  });

  it("refuses the hit after the limit, until the window ends", () => {
    expect(verdict(minute, 4, start, new Date("2026-12-14T10:05:10Z"))).toEqual({
      slowDown: true,
      retryAfterSeconds: 50,
    });
  });

  it("rounds the wait up, and never says zero", () => {
    expect(verdict(minute, 4, start, new Date("2026-12-14T10:05:10.200Z"))).toMatchObject({
      retryAfterSeconds: 50,
    });
    expect(verdict(minute, 9, start, new Date("2026-12-14T10:05:59.999Z"))).toMatchObject({
      retryAfterSeconds: 1,
    });
  });
});

describe("clientIp", () => {
  it("takes the first hop of x-forwarded-for", () => {
    expect(clientIp("203.0.113.7, 10.0.0.1, 10.0.0.2", null)).toBe("203.0.113.7");
    expect(clientIp("  2001:db8::1 ", null)).toBe("2001:db8::1");
  });

  it("falls back to x-real-ip", () => {
    expect(clientIp(null, "198.51.100.4")).toBe("198.51.100.4");
    expect(clientIp(" , ", "198.51.100.4")).toBe("198.51.100.4");
  });

  it("is null with nothing to go by", () => {
    expect(clientIp(null, null)).toBeNull();
    expect(clientIp("", " ")).toBeNull();
  });
});

describe("keys", () => {
  it("keeps limits and subjects apart", () => {
    expect(keySource("swipe", { userId: "u1" })).toBe("swipe:user:u1");
    expect(keySource("deal", { ip: "203.0.113.7" })).toBe("deal:ip:203.0.113.7");
    expect(hashKey("swipe", { userId: "u1" })).not.toBe(hashKey("deal", { userId: "u1" }));
    expect(hashKey("swipe", { userId: "x" })).not.toBe(hashKey("swipe", { ip: "x" }));
  });

  it("stores no address: the key is a SHA-256 hash", () => {
    const key = hashKey("guest", { ip: "203.0.113.7" });
    expect(key).toMatch(/^[0-9a-f]{64}$/);
    expect(key).not.toContain("203.0.113.7");
    expect(hashKey("guest", { ip: "203.0.113.7" })).toBe(key);
  });
});

describe("RULES", () => {
  it("leave room for real people", () => {
    // A fast swiper manages about one a second; every limit stays well above real use.
    expect(RULES.swipe.limit / RULES.swipe.windowSeconds).toBeGreaterThanOrEqual(1);
    for (const rule of Object.values(RULES)) {
      expect(rule.limit).toBeGreaterThan(0);
      expect(rule.windowSeconds).toBeGreaterThan(0);
    }
  });
});

describe("helpers", () => {
  it("recognises a slow-down answer", () => {
    expect(isSlowDown({ slowDown: true, retryAfterSeconds: 3 })).toBe(true);
    expect(isSlowDown([])).toBe(false);
    expect(isSlowDown(null)).toBe(false);
    expect(isSlowDown({ xp: 10, unlocked: [] })).toBe(false);
  });

  it("prunes on about one hit in PRUNE_ONE_IN", () => {
    expect(shouldPrune(0)).toBe(true);
    expect(shouldPrune(1 / PRUNE_ONE_IN - 1e-9)).toBe(true);
    expect(shouldPrune(1 / PRUNE_ONE_IN)).toBe(false);
    expect(shouldPrune(0.999)).toBe(false);
  });

  it("says the wait in words", () => {
    expect(waitInWords(1)).toBe("a few seconds");
    expect(waitInWords(5)).toBe("a few seconds");
    expect(waitInWords(12)).toBe("15 seconds");
    expect(waitInWords(50)).toBe("50 seconds");
    expect(waitInWords(300)).toBe("5 minutes");
  });
});
