import { and, eq, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { swipes, wishlistItems } from "@/lib/db/schema";

type Db = NodePgDatabase;
export type SwipeDirection = "want" | "pass";

/**
 * Save a swipe. Right ("want") also puts the game on the want list; left ("pass") takes it
 * off, in case it was wanted before. Both writes happen together or not at all.
 */
export async function recordSwipe(
  db: Db,
  userId: string,
  appid: number,
  direction: SwipeDirection,
) {
  await db.transaction(async (tx) => {
    await tx
      .insert(swipes)
      .values({ userId, appid, direction })
      .onConflictDoUpdate({
        target: [swipes.userId, swipes.appid],
        set: { direction, createdAt: sql`now()` },
      });
    if (direction === "want") {
      await tx.insert(wishlistItems).values({ userId, appid }).onConflictDoNothing();
    } else {
      await tx
        .delete(wishlistItems)
        .where(and(eq(wishlistItems.userId, userId), eq(wishlistItems.appid, appid)));
    }
  });
}

/**
 * Undo a swipe: forget it and take the game off the want list. Returns which way the swipe
 * went (so its XP can be taken back), or null if there was nothing to undo.
 */
export async function undoSwipe(
  db: Db,
  userId: string,
  appid: number,
): Promise<SwipeDirection | null> {
  return db.transaction(async (tx) => {
    const [removed] = await tx
      .delete(swipes)
      .where(and(eq(swipes.userId, userId), eq(swipes.appid, appid)))
      .returning({ direction: swipes.direction });
    await tx
      .delete(wishlistItems)
      .where(and(eq(wishlistItems.userId, userId), eq(wishlistItems.appid, appid)));
    return removed?.direction ?? null;
  });
}

/** How many games are on this person's want list. */
export async function countWantList(db: Db, userId: string): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(wishlistItems)
    .where(eq(wishlistItems.userId, userId));
  return row?.n ?? 0;
}
