import { randomInt } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { gamerTypes, users } from "@/lib/db/schema";
import {
  ARCHETYPES,
  MODIFIERS,
  type ArchetypeId,
  type ModifierId,
} from "@/lib/gamer-type/archetypes";
import { gamerTypeOf } from "@/lib/gamer-type/engine";
import type { GameFacts, GamerInput, GamerType } from "@/lib/gamer-type/types";

/**
 * The database side of Gamer Type (ADR 0034): read one person's input, store the type it
 * gives, and share it. Everything that decides anything is in the pure files next door.
 */

type Db = NodePgDatabase;

interface InputRow extends Record<string, unknown> {
  source: "owned" | "steam_wishlist" | "want" | "pass";
  appid: number;
  minutes: number | null;
}

interface FactsRow extends Record<string, unknown> {
  appid: number;
  name: string;
  release_year: number | null;
  review_pct: number;
  review_count: number;
  is_free: boolean;
  discount_pct: number;
  tags: string[];
}

/** Everything Gamer Type needs about one person, in two round trips. */
export async function loadGamerInput(db: Db, userId: string): Promise<GamerInput> {
  const [{ rows }, { rows: factRows }] = await Promise.all([
    db.execute<InputRow>(sql`
      select 'owned' as source, appid, playtime_minutes as minutes from owned_games where user_id = ${userId}
      union all
      select 'steam_wishlist', appid, null from steam_wishlist where user_id = ${userId}
      union all
      select direction, appid, null from swipes where user_id = ${userId}
    `),
    // Catalog facts for every game above, with tag names most-applied first. Delisted
    // games are kept: hours spent in a game that left the store still count.
    db.execute<FactsRow>(sql`
      with mine as (
        select appid from owned_games where user_id = ${userId}
        union select appid from steam_wishlist where user_id = ${userId}
        union select appid from swipes where user_id = ${userId}
      )
      select g.appid, g.name,
             extract(year from g.released_at)::int as release_year,
             g.review_pct, g.review_count, g.is_free, g.discount_pct,
             coalesce(array_agg(t.name order by gt.weight desc) filter (where t.name is not null), '{}') as tags
      from games g
      join mine on mine.appid = g.appid
      left join game_tags gt on gt.appid = g.appid
      left join tags t on t.id = gt.tag_id
      group by g.appid
    `),
  ]);

  const input: GamerInput = { library: [], wantList: [], wants: [], passes: [], facts: new Map() };
  for (const r of rows) {
    if (r.source === "owned") input.library.push({ appid: r.appid, minutes: r.minutes ?? 0 });
    else if (r.source === "steam_wishlist") input.wantList.push(r.appid);
    else if (r.source === "want") input.wants.push(r.appid);
    else input.passes.push(r.appid);
  }
  input.wantList.push(...input.wants);
  for (const f of factRows) input.facts.set(f.appid, toFacts(f));
  return input;
}

function toFacts(r: FactsRow): GameFacts {
  return {
    appid: r.appid,
    name: r.name,
    tags: r.tags,
    releaseYear: r.release_year,
    reviewPct: r.review_pct,
    reviewCount: r.review_count,
    isFree: r.is_free,
    discountPct: r.discount_pct,
  };
}

/** A stored type, as the pages read it. */
export interface StoredType {
  type: GamerType;
  computedAt: Date;
  shareCode: string | null;
}

type Row = typeof gamerTypes.$inferSelect;

/**
 * A stored row back into a GamerType. An id the code no longer knows (an archetype renamed
 * since it was stored) gives null, and the caller works the type out again.
 */
function fromRow(row: Row): StoredType | null {
  const known = (id: string): id is ArchetypeId => id === "tourist" || id in ARCHETYPES;
  if (!known(row.primary)) return null;
  if (row.modifier !== null && !(row.modifier in MODIFIERS)) return null;
  return {
    type: {
      primary: row.primary,
      modifier: row.modifier as ModifierId | null,
      provisional: row.provisional,
      ranked: row.ranked.filter((r): r is { id: ArchetypeId; score: number } => known(r.id)),
      features: row.features,
    },
    computedAt: row.computedAt,
    shareCode: row.shareCode,
  };
}

/**
 * Work out this person's type and store it. With too little to go on (under 10 hours played
 * and under 30 swipes), any stored type is deleted, share link and all, and null returned.
 * A type that turns provisional (the library went private) stops being shared.
 */
export async function computeGamerType(db: Db, userId: string): Promise<StoredType | null> {
  const type = gamerTypeOf(await loadGamerInput(db, userId));
  if (!type) {
    await db.delete(gamerTypes).where(eq(gamerTypes.userId, userId));
    return null;
  }
  const values = {
    primary: type.primary,
    modifier: type.modifier,
    provisional: type.provisional,
    features: type.features,
    ranked: type.ranked,
    computedAt: sql`now()`,
  };
  const [row] = await db
    .insert(gamerTypes)
    .values({ userId, ...values })
    .onConflictDoUpdate({
      target: gamerTypes.userId,
      set: {
        ...values,
        ...(type.provisional && { shareCode: null, sharedAt: null }),
      },
    })
    .returning();
  return fromRow(row!);
}

/** The stored type, or null if there is none (or it was stored by older code). */
export async function getGamerType(db: Db, userId: string): Promise<StoredType | null> {
  const [row] = await db.select().from(gamerTypes).where(eq(gamerTypes.userId, userId));
  return row ? fromRow(row) : null;
}

/**
 * The type for the player card page. A Steam account's type is the one stored at its last
 * import, so a shared link stays put between imports; it's worked out here only if there
 * isn't one yet. A provisional type (from swipes) is worked out on every visit, so each
 * swipe counts.
 */
export async function typeForCard(db: Db, userId: string): Promise<StoredType | null> {
  const stored = await getGamerType(db, userId);
  if (stored && !stored.type.provisional) return stored;
  return computeGamerType(db, userId);
}

/** How close someone without a type is to one: swipes so far, and hours played. */
export async function progressToType(
  db: Db,
  userId: string,
): Promise<{ swipes: number; playedHours: number }> {
  const { rows } = await db.execute<{ swipes: number; minutes: number }>(sql`
    select (select count(*)::int from swipes where user_id = ${userId}) as swipes,
           (select coalesce(sum(playtime_minutes), 0)::int from owned_games where user_id = ${userId}) as minutes
  `);
  return { swipes: rows[0]?.swipes ?? 0, playedHours: (rows[0]?.minutes ?? 0) / 60 };
}

// ── Sharing (ADR 0034, option 4B)─────────────────────────────────────────────────────

/** 10 characters from 31 with no look-alikes (no 0/o or 1/l/i): about 50 bits of chance. */
const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
export const SHARE_CODE = /^[a-hjkmnp-z2-9]{10}$/;

export function newShareCode(): string {
  return Array.from({ length: 10 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
}

/**
 * Turn on sharing and return the code: the existing one if it's already shared. Null when
 * there is nothing to share: no stored type, or a provisional one.
 */
export async function shareGamerType(db: Db, userId: string): Promise<string | null> {
  const stored = await getGamerType(db, userId);
  if (!stored || stored.type.provisional) return null;
  if (stored.shareCode) return stored.shareCode;
  // A clash between two random 50-bit codes is near impossible, but the unique index
  // would refuse it, so try again rather than fail.
  for (let attempt = 0; attempt < 3; attempt++) {
    const [row] = await db
      .update(gamerTypes)
      .set({ shareCode: newShareCode(), sharedAt: sql`now()` })
      .where(and(eq(gamerTypes.userId, userId), eq(gamerTypes.provisional, false)))
      .returning({ shareCode: gamerTypes.shareCode })
      .catch((error: unknown) => {
        if ((error as { code?: string }).code === "23505") return [];
        throw error;
      });
    if (row?.shareCode) return row.shareCode;
  }
  return null;
}

/** Take the share link down. The old code stops working for good; sharing again makes a new one. */
export async function stopSharing(db: Db, userId: string): Promise<void> {
  await db
    .update(gamerTypes)
    .set({ shareCode: null, sharedAt: null })
    .where(eq(gamerTypes.userId, userId));
}

export interface SharedType {
  type: GamerType;
  personaName: string | null;
}

/** The type behind a share link, with the Steam name to put on it. Null for any unknown code. */
export async function getSharedType(db: Db, code: string): Promise<SharedType | null> {
  if (!SHARE_CODE.test(code)) return null;
  const [row] = await db
    .select({ gamerType: gamerTypes, personaName: users.personaName })
    .from(gamerTypes)
    .innerJoin(users, eq(users.id, gamerTypes.userId))
    .where(eq(gamerTypes.shareCode, code));
  const stored = row && fromRow(row.gamerType);
  return stored ? { type: stored.type, personaName: row.personaName } : null;
}
