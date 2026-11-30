import { createHash, randomBytes } from "node:crypto";

/**
 * Session tokens. The browser's cookie holds the token itself; the database stores only
 * its SHA-256 hash. Someone holding a copy of the sessions table still can't log in,
 * because they'd need the original token, and a hash can't be reversed.
 */

/** 32 random bytes (256 bits) as URL-safe text: unguessable. */
export function newSessionToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** How long a guest's session (and so their swipes and want list) lasts: a year. */
export const SESSION_TTL_MS = 365 * 24 * 60 * 60 * 1000;
