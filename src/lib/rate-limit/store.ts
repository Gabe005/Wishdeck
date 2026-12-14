import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import {
  keySource,
  PRUNE_AFTER_SECONDS,
  RULES,
  shouldPrune,
  verdict,
  windowStart,
  type Bucket,
  type SlowDown,
  type Subject,
} from "./rules";

type Db = NodePgDatabase;

/**
 * The rate-limit counters, in the `rate_limits` table (ADR 0038). One row per key: who is
 * counted, for which limit. The key is stored hashed, so the table holds no addresses.
 */

export function hashKey(bucket: Bucket, subject: Subject): string {
  return createHash("sha256").update(keySource(bucket, subject)).digest("hex");
}

/**
 * Count one hit and say whether it's allowed. One statement: the row is created, bumped
 * or (when its window has passed) restarted at 1, atomically, so two serverless
 * instances counting at once can't lose a hit.
 */
export async function hit(
  db: Db,
  bucket: Bucket,
  subject: Subject,
  now = new Date(),
): Promise<SlowDown | null> {
  const rule = RULES[bucket];
  const start = windowStart(now, rule.windowSeconds);
  const result = await db.execute<{ hits: number; window_start: Date | string }>(sql`
    INSERT INTO rate_limits (key, window_start, hits)
    VALUES (${hashKey(bucket, subject)}, ${start.toISOString()}, 1)
    ON CONFLICT (key) DO UPDATE SET
      hits = CASE WHEN rate_limits.window_start >= excluded.window_start
                  THEN rate_limits.hits + 1 ELSE 1 END,
      window_start = GREATEST(rate_limits.window_start, excluded.window_start)
    RETURNING hits, window_start
  `);
  const row = result.rows[0]!;
  return verdict(rule, Number(row.hits), new Date(row.window_start), now);
}

/** Delete counters whose window ended long ago. */
export async function prune(db: Db): Promise<void> {
  await db.execute(
    sql`DELETE FROM rate_limits WHERE window_start < now() - make_interval(secs => ${PRUNE_AFTER_SECONDS})`,
  );
}

/** Prune on a random small share of hits, so no scheduled job is needed. */
export function maybePrune(db: Db, random = Math.random()): Promise<void> | null {
  return shouldPrune(random) ? prune(db) : null;
}
