import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  callbackUrl,
  loginProblem,
  nonceIsFresh,
  NONCE_MAX_AGE_MS,
  parseKeyValue,
  STEAM_OPENID_ENDPOINT,
  steamLoginUrl,
  trustedOrigin,
  verifyLogin,
} from "@/lib/steam/openid";

const STEAM_ID = "76561190000000042";
const NOW = new Date("2026-12-03T17:42:30Z");
const RETURN_TO = callbackUrl("http://127.0.0.1:3000", "state-abc");
const VALID = "ns:http://specs.openid.net/auth/2.0\nis_valid:true\n";
// The real answer Steam gave a forged login in the spike (docs/steam-api.md).
const INVALID = readFileSync(
  path.join(import.meta.dirname, "__fixtures__/check-auth-invalid.txt"),
  "utf8",
);

/** What Steam's redirect back to us looks like after a successful login. */
function assertion(overrides: Record<string, string | null> = {}): URLSearchParams {
  const identity = `https://steamcommunity.com/openid/id/${STEAM_ID}`;
  const fields: Record<string, string | null> = {
    state: "state-abc",
    "openid.ns": "http://specs.openid.net/auth/2.0",
    "openid.mode": "id_res",
    "openid.op_endpoint": STEAM_OPENID_ENDPOINT,
    "openid.claimed_id": identity,
    "openid.identity": identity,
    "openid.return_to": RETURN_TO,
    "openid.response_nonce": "2026-12-03T17:42:05ZkXq0b2Fz",
    "openid.assoc_handle": "1234567890",
    "openid.signed": "signed,op_endpoint,claimed_id,identity,return_to,response_nonce,assoc_handle",
    "openid.sig": "W0d2bGx4c2lnbmF0dXJlPQ==",
    ...overrides,
  };
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(fields)) if (value !== null) params.append(key, value);
  return params;
}

function steamSays(text: string, status = 200) {
  return vi.fn<typeof fetch>().mockResolvedValue(new Response(text, { status }));
}

const verify = (params: URLSearchParams, fetchImpl = steamSays(VALID)) =>
  verifyLogin(params, { expectedReturnTo: RETURN_TO, now: NOW, fetchImpl });

describe("steamLoginUrl", () => {
  it("asks Steam to pick the identity and come back to our callback", () => {
    const url = new URL(steamLoginUrl({ returnTo: RETURN_TO, realm: "http://127.0.0.1:3000" }));
    expect(url.origin + url.pathname).toBe(STEAM_OPENID_ENDPOINT);
    expect(url.searchParams.get("openid.mode")).toBe("checkid_setup");
    expect(url.searchParams.get("openid.return_to")).toBe(RETURN_TO);
    expect(url.searchParams.get("openid.realm")).toBe("http://127.0.0.1:3000");
    expect(url.searchParams.get("openid.claimed_id")).toMatch(/identifier_select$/);
  });
});

describe("verifyLogin", () => {
  it("accepts a genuine login and returns the SteamID64", async () => {
    const fetchImpl = steamSays(VALID);
    await expect(verify(assertion(), fetchImpl)).resolves.toEqual({ ok: true, steamId: STEAM_ID });

    // It asked Steam, sending the same fields back with only the mode changed.
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe(STEAM_OPENID_ENDPOINT);
    expect(init?.method).toBe("POST");
    const sent = new URLSearchParams(init?.body as URLSearchParams);
    expect(sent.get("openid.mode")).toBe("check_authentication");
    expect(sent.get("openid.sig")).toBe("W0d2bGx4c2lnbmF0dXJlPQ==");
    expect(sent.has("state")).toBe(false); // our own parameter isn't Steam's business
  });

  it("refuses when Steam says the signature is not genuine", async () => {
    await expect(verify(assertion(), steamSays(INVALID))).resolves.toEqual({
      ok: false,
      reason: "rejected_by_steam",
    });
  });

  it("refuses when Steam can't be asked (no proof is not proof)", async () => {
    const down = vi.fn<typeof fetch>().mockRejectedValue(new TypeError("fetch failed"));
    await expect(verify(assertion(), down)).resolves.toMatchObject({ reason: "steam_unreachable" });
    await expect(verify(assertion(), steamSays("oops", 503))).resolves.toMatchObject({
      reason: "steam_unreachable",
    });
    await expect(verify(assertion(), steamSays("<html>"))).resolves.toMatchObject({
      reason: "steam_unreachable",
    });
  });

  // Every local check refuses BEFORE asking Steam: a forgery never costs a network call.
  it.each([
    ["the person cancelled", { "openid.mode": "cancel" }, "cancelled"],
    ["the mode is wrong", { "openid.mode": "checkid_setup" }, "malformed"],
    ["the signature is missing", { "openid.sig": null }, "malformed"],
    [
      "another provider signed it",
      { "openid.op_endpoint": "https://evil.example/openid" },
      "wrong_endpoint",
    ],
    [
      "it was made for another site",
      { "openid.return_to": "https://evil.example/api/auth/steam/callback?state=state-abc" },
      "wrong_return_to",
    ],
    [
      "it was started in another browser (login CSRF)",
      { "openid.return_to": callbackUrl("http://127.0.0.1:3000", "attackers-state") },
      "wrong_return_to",
    ],
    [
      "the claimed ID isn't a Steam identity",
      {
        "openid.claimed_id": "https://evil.example/openid/id/76561190000000042",
        "openid.identity": "https://evil.example/openid/id/76561190000000042",
      },
      "bad_claimed_id",
    ],
    [
      "the claimed ID is plain http",
      {
        "openid.claimed_id": `http://steamcommunity.com/openid/id/${STEAM_ID}`,
        "openid.identity": `http://steamcommunity.com/openid/id/${STEAM_ID}`,
      },
      "bad_claimed_id",
    ],
    [
      "the ID has extra digits",
      {
        "openid.claimed_id": `https://steamcommunity.com/openid/id/${STEAM_ID}9`,
        "openid.identity": `https://steamcommunity.com/openid/id/${STEAM_ID}9`,
      },
      "bad_claimed_id",
    ],
    [
      "identity and claimed_id disagree",
      { "openid.identity": "https://steamcommunity.com/openid/id/76561190000000001" },
      "bad_claimed_id",
    ],
    [
      "claimed_id isn't covered by the signature",
      { "openid.signed": "signed,op_endpoint,identity,return_to,response_nonce,assoc_handle" },
      "unsigned_field",
    ],
    [
      "return_to isn't covered by the signature",
      { "openid.signed": "signed,op_endpoint,claimed_id,identity,response_nonce,assoc_handle" },
      "unsigned_field",
    ],
    ["the login is old", { "openid.response_nonce": "2026-12-03T17:30:00Zabc" }, "stale_nonce"],
    ["the nonce has no time", { "openid.response_nonce": "abc" }, "stale_nonce"],
  ])("refuses when %s", async (_, overrides, reason) => {
    const fetchImpl = steamSays(VALID);
    await expect(verify(assertion(overrides), fetchImpl)).resolves.toEqual({ ok: false, reason });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("refuses duplicated fields, so we can't check one copy while Steam verifies another", async () => {
    const params = assertion();
    params.append("openid.claimed_id", "https://steamcommunity.com/openid/id/76561190000000001");
    const fetchImpl = steamSays(VALID);
    await expect(verify(params, fetchImpl)).resolves.toEqual({ ok: false, reason: "malformed" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe("nonceIsFresh", () => {
  it("accepts a nonce up to the age limit, and a little clock skew", () => {
    const at = (ms: number) => new Date(NOW.getTime() - ms).toISOString().slice(0, 19) + "Zx";
    expect(nonceIsFresh(at(0), NOW)).toBe(true);
    expect(nonceIsFresh(at(NONCE_MAX_AGE_MS), NOW)).toBe(true);
    expect(nonceIsFresh(at(NONCE_MAX_AGE_MS + 1000), NOW)).toBe(false);
    expect(nonceIsFresh(at(-30_000), NOW)).toBe(true);
    expect(nonceIsFresh(at(-5 * 60_000), NOW)).toBe(false);
    expect(nonceIsFresh(undefined, NOW)).toBe(false);
  });
});

describe("parseKeyValue", () => {
  it("reads Steam's answer, whose values may contain colons", () => {
    const answer = parseKeyValue(INVALID);
    expect(answer.get("ns")).toBe("http://specs.openid.net/auth/2.0");
    expect(answer.get("is_valid")).toBe("false");
  });
});

describe("trustedOrigin", () => {
  it("trusts the configured origin and Vercel's own deployment hosts", () => {
    const env = {
      APP_ORIGIN: "https://wishdeck.example/",
      VERCEL_URL: "wishdeck-abc123.vercel.app",
      NODE_ENV: "production",
    };
    expect(trustedOrigin("https://wishdeck.example", env)).toBe("https://wishdeck.example");
    expect(trustedOrigin("https://wishdeck-abc123.vercel.app", env)).toBe(
      "https://wishdeck-abc123.vercel.app",
    );
  });

  it("refuses any other origin, even one claiming to be us via the Host header", () => {
    const env = { APP_ORIGIN: "https://wishdeck.example", NODE_ENV: "production" };
    expect(trustedOrigin("https://evil.example", env)).toBeNull();
    expect(trustedOrigin("http://wishdeck.example", env)).toBeNull(); // not HTTPS
  });

  it("allows the dev server's loopback addresses, but never in production", () => {
    expect(trustedOrigin("http://127.0.0.1:3000", { NODE_ENV: "development" })).toBe(
      "http://127.0.0.1:3000",
    );
    expect(trustedOrigin("http://localhost:3000", { NODE_ENV: "development" })).toBe(
      "http://localhost:3000",
    );
    expect(trustedOrigin("http://localhost:3000", { NODE_ENV: "production" })).toBeNull();
    expect(trustedOrigin("http://localhost.evil.example", { NODE_ENV: "development" })).toBeNull();
  });
});

describe("loginProblem", () => {
  it("maps each failure to one of four plain messages", () => {
    expect(loginProblem("cancelled")).toBe("cancelled");
    expect(loginProblem("no_state")).toBe("expired");
    expect(loginProblem("wrong_return_to")).toBe("expired");
    expect(loginProblem("stale_nonce")).toBe("expired");
    expect(loginProblem("steam_unreachable")).toBe("steam_down");
    for (const reason of [
      "malformed",
      "wrong_endpoint",
      "bad_claimed_id",
      "unsigned_field",
      "rejected_by_steam",
    ] as const) {
      expect(loginProblem(reason)).toBe("refused");
    }
  });
});
