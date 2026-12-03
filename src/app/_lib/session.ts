import { cookies } from "next/headers";
import { getDb } from "@/lib/db";
import {
  createGuestSession,
  createSession,
  deleteSession,
  findSessionUser,
  type NewSession,
} from "@/lib/session/store";

/**
 * The Next.js side of sessions: reading and writing the cookie. (The token logic itself is
 * framework-free, in src/lib/session/.) The `_lib` folder name keeps this out of routing.
 */

const COOKIE = "wd_session";

async function setSessionCookie(session: NewSession) {
  (await cookies()).set(COOKIE, session.token, {
    httpOnly: true, // JavaScript in the page can't read it
    secure: process.env.NODE_ENV === "production", // HTTPS only (localhost is plain HTTP)
    sameSite: "lax", // not sent on cross-site form posts: blocks request forgery
    path: "/",
    expires: session.expiresAt,
  });
}

/** The current person's user ID, or null for a first-time visitor. Safe in any server code. */
export async function currentUserId(): Promise<string | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  return token ? findSessionUser(getDb(), token) : null;
}

/**
 * The current person's user ID, creating a guest on their first swipe. Only callable where
 * cookies can be written: Server Actions and route handlers.
 */
export async function requireUserId(): Promise<string> {
  const existing = await currentUserId();
  if (existing) return existing;

  const session = await createGuestSession(getDb());
  await setSessionCookie(session);
  return session.userId;
}

/**
 * Start a fresh session for a user who just signed in (ADR 0026). The old token is deleted
 * and a new one issued, never reused: if someone had planted or seen the guest cookie,
 * it doesn't become a key to the Steam account ("session fixation").
 */
export async function startSession(userId: string): Promise<void> {
  const old = (await cookies()).get(COOKIE)?.value;
  if (old) await deleteSession(getDb(), old);
  await setSessionCookie(await createSession(getDb(), userId));
}

/** Sign out: forget this browser's session. The next visit starts as a new guest. */
export async function endSession(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await deleteSession(getDb(), token);
  jar.delete(COOKIE);
}
