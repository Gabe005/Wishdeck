import { describe, expect, it } from "vitest";
import { siteUrl } from "@/lib/site-url";

describe("siteUrl", () => {
  it("prefers APP_ORIGIN", () => {
    expect(
      siteUrl({
        APP_ORIGIN: "https://wishdeck.example",
        VERCEL_PROJECT_PRODUCTION_URL: "other.vercel.app",
      })?.href,
    ).toBe("https://wishdeck.example/");
  });

  it("falls back to Vercel's production address, which comes without a scheme", () => {
    expect(siteUrl({ VERCEL_PROJECT_PRODUCTION_URL: "wishdeck-app.vercel.app" })?.href).toBe(
      "https://wishdeck-app.vercel.app/",
    );
  });

  it("is undefined with neither, or with an empty or malformed APP_ORIGIN", () => {
    expect(siteUrl({})).toBeUndefined();
    expect(siteUrl({ APP_ORIGIN: "" })).toBeUndefined();
    expect(siteUrl({ APP_ORIGIN: "wishdeck" })).toBeUndefined();
  });
});
