import { and, eq, isNull, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { cardsFor } from "@/lib/cards/queries";
import { wishlistItems } from "@/lib/db/schema";
import type { BinderEntry } from "./sorting";

/**
 * The want list as a 9-pocket binder (ADR 0021): every game you swiped right on, with its
 * Steam handoff state (ADR 0003). Loading and saving only: sorting and paging live in
 * sorting.ts, which the browser can import.
 */

type Db = NodePgDatabase;

export async function getBinder(db: Db, userId: string): Promise<BinderEntry[]> {
  const [cards, rows] = await Promise.all([
    cardsFor(sql`
      select appid, row_number() over (order by created_at desc) as slot
      from wishlist_items where user_id = ${userId}
    `),
    db
      .select({
        appid: wishlistItems.appid,
        addedAt: wishlistItems.createdAt,
        sentAt: wishlistItems.sentToSteamAt,
        confirmedAt: wishlistItems.confirmedOnSteamAt,
      })
      .from(wishlistItems)
      .where(eq(wishlistItems.userId, userId)),
  ]);
  const state = new Map(rows.map((r) => [r.appid, r]));
  return cards.flatMap((card) => {
    const row = state.get(card.appid);
    if (!row) return []; // removed between the two queries
    return [
      {
        card,
        addedAt: row.addedAt.toISOString(),
        sentAt: row.sentAt?.toISOString() ?? null,
        confirmedAt: row.confirmedAt?.toISOString() ?? null,
      },
    ];
  });
}

/** Record that "Wishlist on Steam" was clicked. Only the first click's time is kept. */
export async function markSent(db: Db, userId: string, appid: number): Promise<string | null> {
  const [row] = await db
    .update(wishlistItems)
    .set({ sentToSteamAt: sql`now()` })
    .where(
      and(
        eq(wishlistItems.userId, userId),
        eq(wishlistItems.appid, appid),
        isNull(wishlistItems.sentToSteamAt),
      ),
    )
    .returning({ sentAt: wishlistItems.sentToSteamAt });
  return row?.sentAt?.toISOString() ?? null;
}
