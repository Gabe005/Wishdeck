import { sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { NO_SIGNALS, type Signals } from "@/lib/recommender/types";

export interface UserSignals {
  signals: Signals;
  /** Everything never to deal: owned (played or not), Steam wishlist, swiped, starter picks. */
  exclude: Set<number>;
}

interface SignalRow extends Record<string, unknown> {
  source: "owned" | "steam_wishlist" | "want" | "pass" | "starter";
  appid: number;
  minutes: number | null;
}

/** Read one person's taste signals in a single round trip. */
export async function loadSignals(db: NodePgDatabase, userId: string | null): Promise<UserSignals> {
  if (!userId) return { signals: NO_SIGNALS, exclude: new Set() };
  const { rows } = await db.execute<SignalRow>(sql`
    select 'owned' as source, appid, playtime_minutes as minutes from owned_games where user_id = ${userId}
    union all
    select 'steam_wishlist', appid, null from steam_wishlist where user_id = ${userId}
    union all
    select direction, appid, null from swipes where user_id = ${userId}
    union all
    select 'starter', appid, null from starter_picks where user_id = ${userId}
  `);

  const signals: Signals = {
    played: [],
    steamWishlist: [],
    wants: [],
    passes: [],
    starterPicks: [],
  };
  for (const r of rows) {
    if (r.source === "owned" && (r.minutes ?? 0) > 0)
      signals.played.push({ appid: r.appid, minutes: r.minutes! });
    else if (r.source === "steam_wishlist") signals.steamWishlist.push(r.appid);
    else if (r.source === "want") signals.wants.push(r.appid);
    else if (r.source === "pass") signals.passes.push(r.appid);
    else if (r.source === "starter") signals.starterPicks.push(r.appid);
  }
  return { signals, exclude: new Set(rows.map((r) => r.appid)) };
}
