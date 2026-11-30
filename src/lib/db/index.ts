import { attachDatabasePool } from "@vercel/functions";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { withVerifiedSsl } from "@/lib/db/connection-string";
import { getServerEnv } from "@/lib/env";

/**
 * The app's database handle: Drizzle ORM on top of a node-postgres connection pool.
 *
 * Why a pool: opening a Postgres connection costs several network round trips (TCP, TLS,
 * auth). A pool keeps a few connections open and lends one out per query.
 *
 * Why created on first use: `next build` (and CI) import this file without ever querying.
 * Creating the pool lazily means a build never needs DATABASE_URL.
 *
 * Driver choice (from Neon's guidance for Vercel): node-postgres with a pooled connection
 * string, plus Vercel's attachDatabasePool. See docs/decisions/0013-db-driver-node-postgres.md.
 */
let pool: Pool | undefined;
let db: NodePgDatabase | undefined;

export function getDb(): NodePgDatabase {
  if (!db) {
    pool = new Pool({
      // DATABASE_URL is Neon's *pooled* string (hostname ends in "-pooler"), which is
      // right for app traffic. Migrations use DATABASE_URL_UNPOOLED (drizzle.config.ts).
      connectionString: withVerifiedSsl(getServerEnv().DATABASE_URL),
    });

    // On Vercel, keeps a function instance alive just long enough to close idle
    // connections cleanly instead of leaking them. Locally and in scripts it does nothing.
    attachDatabasePool(pool);

    db = drizzle({ client: pool });
  }
  return db;
}

/** Close every connection. Scripts call this at the end so the process can exit. */
export async function closeDb(): Promise<void> {
  await pool?.end();
  pool = undefined;
  db = undefined;
}
