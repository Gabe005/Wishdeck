import { describe, expect, it } from "vitest";
import { parseServerEnv } from "@/lib/env";

const validUrl = "postgresql://user:password@example.neon.tech/neondb?sslmode=require";

describe("parseServerEnv", () => {
  it("accepts a Postgres connection string", () => {
    const env = parseServerEnv({ DATABASE_URL: validUrl });
    expect(env.DATABASE_URL).toBe(validUrl);
    expect(env.STEAM_API_KEY).toBeUndefined();
  });

  it("explains how to fix a missing DATABASE_URL", () => {
    expect(() => parseServerEnv({})).toThrow(/DATABASE_URL is missing.*neon deploy/);
  });

  it("rejects a URL that isn't Postgres", () => {
    expect(() => parseServerEnv({ DATABASE_URL: "https://example.com" })).toThrow(
      /must be a Postgres connection string/,
    );
  });

  it("treats an empty Steam API key (copied from .env.example) as not set", () => {
    const env = parseServerEnv({ DATABASE_URL: validUrl, STEAM_API_KEY: "" });
    expect(env.STEAM_API_KEY).toBeUndefined();
  });
});

describe("APP_ORIGIN", () => {
  it("is optional, and must be a URL when set", () => {
    expect(parseServerEnv({ DATABASE_URL: validUrl, APP_ORIGIN: "" }).APP_ORIGIN).toBeUndefined();
    expect(
      parseServerEnv({ DATABASE_URL: validUrl, APP_ORIGIN: "https://wishdeck.example" }).APP_ORIGIN,
    ).toBe("https://wishdeck.example");
    expect(() => parseServerEnv({ DATABASE_URL: validUrl, APP_ORIGIN: "wishdeck" })).toThrow(
      /APP_ORIGIN must be a URL/,
    );
  });
});
