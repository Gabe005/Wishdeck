import { sql } from "drizzle-orm";
import { getDb } from "@/lib/db";

export type DatabaseCheck = { ok: true; latencyMs: number } | { ok: false };

/**
 * Runs the cheapest possible query (`select 1`) and times the round trip.
 * Never throws: callers get { ok: false } and the details go to the server log only.
 */
export async function checkDatabase(): Promise<DatabaseCheck> {
  const started = performance.now();
  try {
    await getDb().execute(sql`select 1`);
    return { ok: true, latencyMs: Math.round(performance.now() - started) };
  } catch (error) {
    console.error("[db] health check failed:", error);
    return { ok: false };
  }
}
