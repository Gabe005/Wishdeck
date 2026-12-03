import { describe, expect, it } from "vitest";
import { compactAgo, freshness, relativeTime } from "@/lib/details/freshness";

const now = Date.UTC(2026, 10, 30, 12);
const daysAgo = (d: number) => new Date(now - d * 24 * 60 * 60 * 1000);

describe("relativeTime", () => {
  it("reads naturally at every scale", () => {
    expect(relativeTime(daysAgo(0), now)).toBe("today");
    expect(relativeTime(daysAgo(1), now)).toBe("yesterday");
    expect(relativeTime(daysAgo(12), now)).toBe("12 days ago");
    expect(relativeTime(daysAgo(120), now)).toBe("4 months ago");
    expect(relativeTime(daysAgo(711), now)).toBe("2 years ago"); // Stardew's last patch
  });
});

describe("freshness", () => {
  it("rates how actively a game is patched", () => {
    expect(freshness(daysAgo(5), now)).toBe("fresh");
    expect(freshness(daysAgo(60), now)).toBe("active");
    expect(freshness(daysAgo(400), now)).toBe("quiet");
    expect(freshness(daysAgo(1000), now)).toBe("dormant");
    expect(freshness(null, now)).toBe("unknown");
  });
});

describe("compactAgo", () => {
  it("fits a big stat number", () => {
    expect(compactAgo(daysAgo(0), now)).toBe("today");
    expect(compactAgo(daysAgo(12), now)).toBe("12d ago");
    expect(compactAgo(daysAgo(120), now)).toBe("4 mo ago");
    expect(compactAgo(daysAgo(400), now)).toBe("13 mo ago");
    expect(compactAgo(daysAgo(2200), now)).toBe("6 yrs ago");
    expect(compactAgo(daysAgo(500), now)).toBe("16 mo ago");
    expect(compactAgo(daysAgo(800), now)).toBe("2 yrs ago");
  });
});
