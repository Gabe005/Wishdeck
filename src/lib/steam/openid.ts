/**
 * Sign in through Steam: OpenID 2.0, hand-rolled (ADR 0026).
 *
 * OpenID proves one thing: "Steam says this browser belongs to SteamID X". It grants no
 * permissions, and we never see a password. The danger is believing a claim Steam didn't
 * make, so `verifyLogin` refuses anything that isn't exactly what we asked Steam for,
 * then asks Steam itself whether the signature is genuine (`check_authentication`).
 *
 * The flow, end to end, is drawn in docs/build-guide/03-steam-sign-in.md.
 */

export const STEAM_OPENID_ENDPOINT = "https://steamcommunity.com/openid/login";
const OPENID_NS = "http://specs.openid.net/auth/2.0";
const IDENTIFIER_SELECT = "http://specs.openid.net/auth/2.0/identifier_select";

/** A Steam identity URL. The 17 digits are the SteamID64; every one starts 7656119. */
const CLAIMED_ID = /^https:\/\/steamcommunity\.com\/openid\/id\/(7656119\d{10})$/;

/** Fields Steam must have signed, or someone could have swapped them in transit. */
const MUST_BE_SIGNED = [
  "op_endpoint",
  "claimed_id",
  "identity",
  "return_to",
  "response_nonce",
  "assoc_handle",
] as const;

/** How old a login may be. Steam refuses to verify one twice; this also bounds the window. */
export const NONCE_MAX_AGE_MS = 5 * 60 * 1000;
/** Allowed clock difference between Steam and us, for nonces that look slightly future. */
const CLOCK_SKEW_MS = 60 * 1000;

/** Where to send the browser to log in on Steam's own page. */
export function steamLoginUrl({ returnTo, realm }: { returnTo: string; realm: string }): string {
  const params = new URLSearchParams({
    "openid.ns": OPENID_NS,
    "openid.mode": "checkid_setup",
    "openid.return_to": returnTo,
    "openid.realm": realm,
    "openid.identity": IDENTIFIER_SELECT,
    "openid.claimed_id": IDENTIFIER_SELECT,
  });
  return `${STEAM_OPENID_ENDPOINT}?${params}`;
}

export type LoginFailure =
  /** The person pressed Cancel on Steam. */
  | "cancelled"
  /** Missing, duplicated or unexpected openid.* fields. */
  | "malformed"
  /** Signed by someone other than Steam's login endpoint. */
  | "wrong_endpoint"
  /** Meant for another site, another callback, or another browser (state mismatch). */
  | "wrong_return_to"
  /** Not a Steam identity URL, or identity and claimed_id disagree. */
  | "bad_claimed_id"
  /** A field we rely on isn't covered by the signature. */
  | "unsigned_field"
  /** Older than NONCE_MAX_AGE_MS, or unreadable. */
  | "stale_nonce"
  /** Steam answered is_valid:false: a forgery, or a login used twice. */
  | "rejected_by_steam"
  /** Steam didn't answer properly; nothing is proven. */
  | "steam_unreachable";

export type LoginResult = { ok: true; steamId: string } | { ok: false; reason: LoginFailure };

export interface VerifyOptions {
  /** Exactly the return_to we sent Steam, state included. */
  expectedReturnTo: string;
  now?: Date;
  /** Injected in tests. */
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

const fail = (reason: LoginFailure): LoginResult => ({ ok: false, reason });

/**
 * Check a login that Steam redirected back to us. `params` is the callback's query string.
 * Cheap local checks come first, so a forgery is refused without a call to Steam.
 */
export async function verifyLogin(
  params: URLSearchParams,
  { expectedReturnTo, now = new Date(), fetchImpl = fetch, timeoutMs = 8_000 }: VerifyOptions,
): Promise<LoginResult> {
  // Each openid.* field exactly once. With duplicates, we might check one copy while Steam
  // verifies the other.
  const openid = new Map<string, string>();
  for (const [key, value] of params) {
    if (!key.startsWith("openid.")) continue;
    if (openid.has(key)) return fail("malformed");
    openid.set(key, value);
  }
  const field = (name: string) => openid.get(`openid.${name}`);

  if (field("mode") === "cancel") return fail("cancelled");
  if (field("mode") !== "id_res" || field("ns") !== OPENID_NS) return fail("malformed");
  if (!field("sig") || !field("signed") || !field("assoc_handle")) return fail("malformed");

  if (field("op_endpoint") !== STEAM_OPENID_ENDPOINT) return fail("wrong_endpoint");
  if (field("return_to") !== expectedReturnTo) return fail("wrong_return_to");

  const claimed = CLAIMED_ID.exec(field("claimed_id") ?? "");
  if (!claimed || field("identity") !== field("claimed_id")) return fail("bad_claimed_id");

  const signed = new Set(field("signed")!.split(","));
  if (!MUST_BE_SIGNED.every((name) => signed.has(name))) return fail("unsigned_field");

  if (!nonceIsFresh(field("response_nonce"), now)) return fail("stale_nonce");

  const verdict = await askSteam(openid, fetchImpl, timeoutMs);
  if (verdict !== "valid") return fail(verdict);
  return { ok: true, steamId: claimed[1]! };
}

/** A nonce starts with its UTC creation time: "2026-12-03T17:42:05Z" plus unique text. */
export function nonceIsFresh(nonce: string | undefined, now: Date): boolean {
  const stamp = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z)/.exec(nonce ?? "")?.[1];
  if (!stamp) return false;
  const age = now.getTime() - Date.parse(stamp);
  return age <= NONCE_MAX_AGE_MS && age >= -CLOCK_SKEW_MS;
}

/**
 * check_authentication: send the fields back to Steam, which says whether it really signed
 * them. The answer is OpenID's key-value text ("is_valid:true\n"), not JSON.
 */
async function askSteam(
  openid: Map<string, string>,
  fetchImpl: typeof fetch,
  timeoutMs: number,
): Promise<"valid" | "rejected_by_steam" | "steam_unreachable"> {
  const body = new URLSearchParams([...openid]);
  body.set("openid.mode", "check_authentication");
  let text: string;
  try {
    const response = await fetchImpl(STEAM_OPENID_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "User-Agent": "Wishdeck/0.1",
      },
      body,
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) return "steam_unreachable";
    text = await response.text();
  } catch {
    return "steam_unreachable";
  }
  const answer = parseKeyValue(text);
  if (answer.get("ns") !== OPENID_NS || !answer.has("is_valid")) return "steam_unreachable";
  return answer.get("is_valid") === "true" ? "valid" : "rejected_by_steam";
}

/** OpenID's key-value form: one "key:value" per line. */
export function parseKeyValue(text: string): Map<string, string> {
  const pairs = new Map<string, string>();
  for (const line of text.split("\n")) {
    const colon = line.indexOf(":");
    if (colon > 0) pairs.set(line.slice(0, colon), line.slice(colon + 1).trim());
  }
  return pairs;
}

// ── Which origins may receive a login ────────────────────────────────────────────────

export interface OriginEnv {
  /** Our public address in production, e.g. https://wishdeck-app.vercel.app. */
  APP_ORIGIN?: string;
  /** Set by Vercel itself (host names, no scheme). */
  VERCEL_PROJECT_PRODUCTION_URL?: string;
  VERCEL_BRANCH_URL?: string;
  VERCEL_URL?: string;
  NODE_ENV?: string;
}

/**
 * The origin to put in return_to and realm, or null if this request's origin isn't ours.
 *
 * Why not just trust the request: return_to must be OUR address, so that a login made for
 * another site can't be replayed here. If we took the origin from the request's Host
 * header, an attacker could send a request claiming to be that other site, and the check
 * would compare their URL with itself. So the origin comes from configuration; the dev
 * server's own loopback addresses are allowed only outside production.
 */
export function trustedOrigin(requestOrigin: string, env: OriginEnv): string | null {
  const allowed = new Set(
    [
      env.APP_ORIGIN,
      env.VERCEL_PROJECT_PRODUCTION_URL && `https://${env.VERCEL_PROJECT_PRODUCTION_URL}`,
      env.VERCEL_BRANCH_URL && `https://${env.VERCEL_BRANCH_URL}`,
      env.VERCEL_URL && `https://${env.VERCEL_URL}`,
    ]
      .filter((origin): origin is string => !!origin)
      .map((origin) => origin.replace(/\/+$/, "")),
  );
  if (allowed.has(requestOrigin)) return requestOrigin;
  const loopback = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(requestOrigin);
  return loopback && env.NODE_ENV !== "production" ? requestOrigin : null;
}

/** Our callback, carrying the one-time state that ties the login to this browser. */
export function callbackUrl(origin: string, state: string): string {
  return `${origin}/api/auth/steam/callback?state=${encodeURIComponent(state)}`;
}

/**
 * What the person is told when a login fails. Four plain messages, never the internal
 * reason: a forger learns nothing about which check caught them.
 */
/** What the import screen tells someone whose sign-in didn't work. "too_many": the
 * sign-in rate limit (ADR 0038), set by the route rather than by loginProblem. */
export type LoginProblem = "cancelled" | "expired" | "refused" | "steam_down" | "too_many";

export function loginProblem(reason: LoginFailure | "no_state"): LoginProblem {
  switch (reason) {
    case "cancelled":
      return "cancelled";
    // Took too long, or the login was started in another tab or browser.
    case "no_state":
    case "wrong_return_to":
    case "stale_nonce":
      return "expired";
    case "steam_unreachable":
      return "steam_down";
    default:
      return "refused";
  }
}
