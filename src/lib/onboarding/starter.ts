import { and, eq, isNotNull, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import type { CardData } from "@/lib/cards/card";
import { cardsFor } from "@/lib/cards/queries";
import { starterPicks, users } from "@/lib/db/schema";

/**
 * First-visit onboarding (ADR 0023): pick 3 games you love. They join your taste vector
 * (src/lib/recommender/taste.ts) as one of the signals the recommender deals from.
 */

type Db = NodePgDatabase;

/** Whether this visitor still needs to pick (or skip) their starter games. */
export async function needsOnboarding(db: Db, userId: string | null): Promise<boolean> {
  if (!userId) return true;
  const [done] = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.id, userId), isNotNull(users.onboardedAt)));
  return !done;
}

/** The grid people start from: the most-reviewed games, so most visitors know several. */
export function getStarterChoices(limit = 30): Promise<CardData[]> {
  return cardsFor(sql`
    select appid, row_number() over (order by popularity_rank) as slot
    from games
    where delisted_at is null and popularity_rank is not null
    order by popularity_rank
    limit ${limit}
  `);
}

/** Escape LIKE's wildcards, so searching "100%" looks for a percent sign. */
export const escapeLike = (text: string) => text.replace(/[\\%_]/g, (c) => `\\${c}`);

/**
 * Games whose name contains the search text, most-reviewed first. Every word must appear
 * ("witcher 3" finds "The Witcher 3: Wild Hunt"), in any order.
 */
export function searchGames(query: string, limit = 12): Promise<CardData[]> {
  const words = query.trim().split(/\s+/).filter(Boolean).slice(0, 6);
  if (words.length === 0) return Promise.resolve([]);
  const matches = sql.join(
    words.map((w) => sql`name ilike ${`%${escapeLike(w)}%`}`),
    sql` and `,
  );
  return cardsFor(sql`
    select appid, row_number() over (order by popularity_rank) as slot
    from games
    where delisted_at is null and ${matches}
    order by popularity_rank
    limit ${limit}
  `);
}

/** This person's current starter picks, as cards (to pre-fill the picker when re-picking). */
export function getStarterPicks(userId: string): Promise<CardData[]> {
  return cardsFor(sql`
    select appid, row_number() over (order by created_at) as slot
    from starter_picks where user_id = ${userId}
  `);
}

/** Send someone back to the picker. Their old picks stay until they save new ones. */
export async function reopenOnboarding(db: Db, userId: string): Promise<void> {
  await db.update(users).set({ onboardedAt: null }).where(eq(users.id, userId));
}

/** Mark onboarding done without changing the picks (skipping, or keeping old picks). */
export async function finishOnboarding(db: Db, userId: string): Promise<void> {
  await db
    .update(users)
    .set({ onboardedAt: sql`now()` })
    .where(eq(users.id, userId));
}

/** Save the picks and mark onboarding done. Picking again replaces the old picks. */
export async function saveStarterPicks(db: Db, userId: string, appids: number[]): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.delete(starterPicks).where(eq(starterPicks.userId, userId));
    if (appids.length > 0) {
      await tx.insert(starterPicks).values(appids.map((appid) => ({ userId, appid })));
    }
    await tx
      .update(users)
      .set({ onboardedAt: sql`now()` })
      .where(eq(users.id, userId));
  });
}
