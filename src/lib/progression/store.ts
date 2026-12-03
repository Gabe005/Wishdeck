import { eq, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { RARITY_CUTOFFS, rarityFor } from "@/lib/cards/card";
import { games, userAchievements, users } from "@/lib/db/schema";
import { newlyUnlocked, xpForSwipe, type Direction, type SwipeStats } from "./progression";

type Db = NodePgDatabase;

export interface UnlockedAchievement {
  id: string;
  title: string;
  description: string;
}

export interface SwipeProgress {
  xp: number;
  unlocked: UnlockedAchievement[];
}

/** A game's rarity, judged on the server (the browser's word isn't trusted for XP). */
async function rarityOf(db: Db, appid: number) {
  const [row] = await db
    .select({
      rank: games.popularityRank,
      size: sql<number>`(select count(*) from games where delisted_at is null)::int`,
    })
    .from(games)
    .where(eq(games.appid, appid));
  return rarityFor(row?.rank ?? null, row?.size ?? 0);
}

async function swipeStats(db: Db, userId: string, localHour: number | null): Promise<SwipeStats> {
  const { rows } = await db.execute<{
    swipes: number;
    wants: number;
    passes: number;
    holo_wants: number;
    free_wants: number;
    big_discount_wants: number;
  }>(sql`
    with size as (select count(*)::float as n from games where delisted_at is null)
    select
      count(*)::int as swipes,
      count(*) filter (where s.direction = 'want')::int as wants,
      count(*) filter (where s.direction = 'pass')::int as passes,
      count(*) filter (where s.direction = 'want'
        and g.popularity_rank / (select n from size) > ${RARITY_CUTOFFS.holo})::int as holo_wants,
      count(*) filter (where s.direction = 'want' and g.is_free)::int as free_wants,
      count(*) filter (where s.direction = 'want' and g.discount_pct >= 75)::int as big_discount_wants
    from swipes s
    join games g using (appid)
    where s.user_id = ${userId}
  `);
  const r = rows[0]!;
  return {
    swipes: r.swipes,
    wants: r.wants,
    passes: r.passes,
    holoWants: r.holo_wants,
    freeWants: r.free_wants,
    bigDiscountWants: r.big_discount_wants,
    nightSwipe: localHour !== null && localHour < 4,
  };
}

/** After a swipe: award XP and unlock any achievements it earned. */
export async function applySwipeProgress(
  db: Db,
  userId: string,
  appid: number,
  direction: Direction,
  localHour: number | null,
): Promise<SwipeProgress> {
  const gained = xpForSwipe(direction, await rarityOf(db, appid));
  const [user] = await db
    .update(users)
    .set({ xp: sql`${users.xp} + ${gained}`, lastSeenAt: sql`now()` })
    .where(eq(users.id, userId))
    .returning({ xp: users.xp });

  const [stats, owned] = await Promise.all([
    swipeStats(db, userId, localHour),
    db
      .select({ id: userAchievements.achievementId })
      .from(userAchievements)
      .where(eq(userAchievements.userId, userId)),
  ]);
  const fresh = newlyUnlocked(stats, new Set(owned.map((a) => a.id)));
  let unlocked: UnlockedAchievement[] = [];
  if (fresh.length > 0) {
    // onConflictDoNothing + returning: if two swipes race, each achievement is announced once.
    const inserted = await db
      .insert(userAchievements)
      .values(fresh.map((a) => ({ userId, achievementId: a.id })))
      .onConflictDoNothing()
      .returning({ id: userAchievements.achievementId });
    const ids = new Set(inserted.map((r) => r.id));
    unlocked = fresh
      .filter((a) => ids.has(a.id))
      .map(({ id, title, description }) => ({ id, title, description }));
  }
  return { xp: user?.xp ?? 0, unlocked };
}

/** After an undo: take back the XP that swipe earned (achievements stay unlocked). */
export async function reverseSwipeProgress(
  db: Db,
  userId: string,
  appid: number,
  direction: Direction,
): Promise<number> {
  const lost = xpForSwipe(direction, await rarityOf(db, appid));
  const [user] = await db
    .update(users)
    .set({ xp: sql`greatest(0, ${users.xp} - ${lost})` })
    .where(eq(users.id, userId))
    .returning({ xp: users.xp });
  return user?.xp ?? 0;
}

export async function getXp(db: Db, userId: string): Promise<number> {
  const [user] = await db.select({ xp: users.xp }).from(users).where(eq(users.id, userId));
  return user?.xp ?? 0;
}
