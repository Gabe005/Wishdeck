import { describe, expect, it } from "vitest";
import { triesSteamApp } from "@/lib/steam/open";

const WINDOWS_CHROME =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0 Safari/537.36";
const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 19_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.1 Mobile/15E148 Safari/604.1";
const ANDROID =
  "Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0 Mobile Safari/537.36";

describe("triesSteamApp", () => {
  it("tries the Steam app on a desktop with a mouse", () => {
    expect(triesSteamApp({ finePointer: true, userAgent: WINDOWS_CHROME })).toBe(true);
  });

  it("goes straight to the website on phones", () => {
    expect(triesSteamApp({ finePointer: false, userAgent: IPHONE })).toBe(false);
    expect(triesSteamApp({ finePointer: false, userAgent: ANDROID })).toBe(false);
  });

  it("goes to the website on a touch-only screen, even with a desktop browser", () => {
    expect(triesSteamApp({ finePointer: false, userAgent: WINDOWS_CHROME })).toBe(false);
  });
});
