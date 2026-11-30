import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { backoffDelayMs, pacing, SteamRequestError, steamGetJson } from "@/lib/steam/http";

const schema = z.object({ ok: z.boolean() });
const SECRET_URL = "https://api.steampowered.com/x?key=SECRET123";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

describe("steamGetJson", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    pacing.minIntervalMs = 0;
    pacing.retryBaseMs = 1;
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    fetchMock.mockReset();
    vi.unstubAllGlobals();
  });

  it("returns validated data", async () => {
    fetchMock.mockResolvedValueOnce(json({ ok: true, extra: "ignored" }));
    await expect(steamGetJson(SECRET_URL, schema, { label: "Test" })).resolves.toEqual({
      ok: true,
    });
  });

  it("retries rate limits and server errors, then succeeds", async () => {
    fetchMock
      .mockResolvedValueOnce(json({}, 429))
      .mockResolvedValueOnce(json({}, 503))
      .mockResolvedValueOnce(json({ ok: true }));
    await expect(steamGetJson(SECRET_URL, schema, { label: "Test" })).resolves.toEqual({
      ok: true,
    });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("retries network failures", async () => {
    fetchMock
      .mockRejectedValueOnce(new TypeError("fetch failed"))
      .mockResolvedValueOnce(json({ ok: true }));
    await expect(steamGetJson(SECRET_URL, schema, { label: "Test" })).resolves.toEqual({
      ok: true,
    });
  });

  it("retries when the connection drops halfway through the body (not 'not JSON')", async () => {
    const brokenBody = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('{"ok": tr'));
        controller.error(new Error("terminated"));
      },
    });
    fetchMock
      .mockResolvedValueOnce(new Response(brokenBody, { status: 200 }))
      .mockResolvedValueOnce(json({ ok: true }));
    await expect(steamGetJson(SECRET_URL, schema, { label: "Test" })).resolves.toEqual({
      ok: true,
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("does not retry errors that retrying can't fix (403)", async () => {
    fetchMock.mockResolvedValue(json({}, 403));
    await expect(steamGetJson(SECRET_URL, schema, { label: "Test" })).rejects.toThrow(
      "Test: HTTP 403",
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("gives up after maxAttempts", async () => {
    // A fresh Response per call: a body can only be read once.
    fetchMock.mockImplementation(async () => json({}, 500));
    await expect(
      steamGetJson(SECRET_URL, schema, { label: "Test", maxAttempts: 3 }),
    ).rejects.toThrow(/gave up after 3 attempts \(HTTP 500\)/);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("reports an HTML page instead of JSON clearly", async () => {
    fetchMock.mockResolvedValueOnce(new Response("<!DOCTYPE html><html></html>", { status: 200 }));
    await expect(steamGetJson(SECRET_URL, schema, { label: "Test" })).rejects.toThrow(
      "Test: response was not JSON",
    );
  });

  it("reports where an unexpected shape differs", async () => {
    fetchMock.mockResolvedValueOnce(json({ ok: "yes" }));
    await expect(steamGetJson(SECRET_URL, schema, { label: "Test" })).rejects.toThrow(/at "ok"/);
  });

  it("never puts the URL (which may hold the API key) in error messages", async () => {
    fetchMock.mockResolvedValue(json({}, 404));
    const error = await steamGetJson(SECRET_URL, schema, { label: "Test" }).catch(
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(SteamRequestError);
    expect(String((error as Error).message)).not.toContain("SECRET123");
  });
});

describe("backoffDelayMs", () => {
  it("doubles each retry, with at most 25% jitter", () => {
    for (const [retry, base] of [
      [1, 2000],
      [2, 4000],
      [3, 8000],
    ] as const) {
      const delay = backoffDelayMs(retry, 2000);
      expect(delay).toBeGreaterThanOrEqual(base);
      expect(delay).toBeLessThanOrEqual(base * 1.25);
    }
  });
});
