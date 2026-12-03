import { and, eq, gt, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { sessions, users } from "@/lib/db/schema";
import { hashToken, newSessionToken, SESSION_TTL_MS } from "@/lib/session/tokens";

type Db = NodePgDatabase;

export interface NewSession {
  token: string;
  userId: string;
  expiresAt: Date;
}

/** Create a guest (a user with no Steam account yet) and a session for them. */
export async function createGuestSession(db: Db): Promise<NewSession> {
  const token = newSessionToken();
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  const userId = await db.transaction(async (tx) => {
    const [user] = await tx.insert(users).values({}).returning({ id: users.id });
    await tx.insert(sessions).values({ tokenHash: hashToken(token), userId: user!.id, expiresAt });
    return user!.id;
  });
  return { token, userId, expiresAt };
}

/** The user a session token belongs to, or null if the token is unknown or expired. */
export async function findSessionUser(db: Db, token: string): Promise<string | null> {
  const [row] = await db
    .select({ userId: sessions.userId })
    .from(sessions)
    .where(and(eq(sessions.tokenHash, hashToken(token)), gt(sessions.expiresAt, sql`now()`)));
  return row?.userId ?? null;
}

/** A new session for an existing user (signing in through Steam, M3). */
export async function createSession(db: Db, userId: string): Promise<NewSession> {
  const token = newSessionToken();
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  await db.insert(sessions).values({ tokenHash: hashToken(token), userId, expiresAt });
  return { token, userId, expiresAt };
}

/** Forget a session (signing out, or replacing it at sign-in). Unknown tokens are ignored. */
export async function deleteSession(db: Db, token: string): Promise<void> {
  await db.delete(sessions).where(eq(sessions.tokenHash, hashToken(token)));
}
