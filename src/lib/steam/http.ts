import type { z } from "zod";

/**
 * Polite, resilient GET requests to Steam.
 *
 * - One request at a time, at least `minIntervalMs` apart, so we never hammer Steam.
 * - Retries with exponential backoff on rate limits (429), server errors (5xx) and network
 *   failures. Other errors (400, 403, 404) fail immediately: retrying won't fix them.
 * - Every response is validated against a Zod schema, so a change in Steam's format fails
 *   loudly here instead of writing bad data to the database.
 * - Error messages use a short label, never the URL, because some URLs carry our API key.
 */

const USER_AGENT = "Wishdeck/0.1";
const RETRYABLE_STATUS = new Set([429, 500, 502, 503, 504]);

export const pacing = {
  /** Minimum gap between two requests. Tests set this to 0. */
  minIntervalMs: 1000,
  /** First retry waits about this long; each further retry doubles it. */
  retryBaseMs: 2000,
};

export class SteamRequestError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "SteamRequestError";
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Pacing is per host: Steam rate-limits store.steampowered.com and api.steampowered.com
// separately, so a call to one never needs to wait for a call to the other.
const nextSlotAt = new Map<string, number>();
async function waitForTurn(url: string) {
  const host = new URL(url).host;
  const now = Date.now();
  const slot = nextSlotAt.get(host) ?? 0;
  nextSlotAt.set(host, Math.max(now, slot) + pacing.minIntervalMs);
  if (slot > now) await sleep(slot - now);
}

/** Delay before retry number `retry` (1, 2, 3...): 2s, 4s, 8s... plus up to 25% jitter. */
export function backoffDelayMs(retry: number, baseMs = pacing.retryBaseMs): number {
  const exponential = baseMs * 2 ** (retry - 1);
  return Math.round(exponential + Math.random() * exponential * 0.25);
}

export interface SteamGetOptions {
  /** Short description used in errors and logs, e.g. "GetItems (200 apps)". */
  label: string;
  maxAttempts?: number;
  timeoutMs?: number;
}

export async function steamGetJson<Schema extends z.ZodType>(
  url: string,
  schema: Schema,
  { label, maxAttempts = 5, timeoutMs = 30_000 }: SteamGetOptions,
): Promise<z.infer<Schema>> {
  let lastProblem = "";

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    if (attempt > 1) await sleep(backoffDelayMs(attempt - 1));
    await waitForTurn(url);

    let response: Response;
    let text: string;
    try {
      response = await fetch(url, {
        headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
        signal: AbortSignal.timeout(timeoutMs),
      });
      // Download the whole body inside the same try: the timeout also covers the download,
      // and a timeout or dropped connection halfway through is a network problem to retry,
      // not a malformed response. (Found the hard way: a slow 5 MB app-list page timed out
      // mid-download and was misreported as "not JSON".)
      text = await response.text();
    } catch (error) {
      // Timeouts, DNS failures, dropped connections: worth another try.
      lastProblem = `network error: ${error instanceof Error ? error.message : String(error)}`;
      continue;
    }

    if (!response.ok) {
      if (!RETRYABLE_STATUS.has(response.status)) {
        throw new SteamRequestError(`${label}: HTTP ${response.status}`, response.status);
      }
      lastProblem = `HTTP ${response.status}`;
      continue;
    }

    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      // A complete response that isn't JSON. Steam's appreviews endpoint answers with an
      // HTML page, for example (see docs/steam-api.md). Retrying won't change that.
      throw new SteamRequestError(`${label}: response was not JSON`, response.status);
    }

    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      throw new SteamRequestError(
        `${label}: unexpected response shape at "${firstIssue?.path.join(".")}": ${firstIssue?.message}`,
      );
    }
    return parsed.data;
  }

  throw new SteamRequestError(`${label}: gave up after ${maxAttempts} attempts (${lastProblem})`);
}
