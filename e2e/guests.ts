import type { BrowserContext } from "@playwright/test";
import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { findSessionUser } from "@/lib/session/store";

/**
 * Delete the guest a test created (its swipes, picks and binder go with it, by cascade),
 * so test runs leave nothing behind in the database.
 */
export async function deleteGuest(context: BrowserContext): Promise<void> {
  const cookie = (await context.cookies()).find((c) => c.name === "wd_session");
  if (!cookie) return;
  const db = getDb();
  const userId = await findSessionUser(db, cookie.value);
  if (userId) await db.delete(users).where(eq(users.id, userId));
}
