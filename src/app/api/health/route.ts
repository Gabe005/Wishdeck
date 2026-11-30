import { connection } from "next/server";
import { checkDatabase } from "@/lib/db/health";

/**
 * GET /api/health → 200 when the app can reach the database, 503 when it can't.
 * Used to check a deploy at a glance, and later by uptime monitoring.
 */
export async function GET() {
  // With Cache Components on, a GET handler can be prerendered at build time.
  // connection() marks this one as request-time only: a health check must be live.
  await connection();

  const result = await checkDatabase();
  if (!result.ok) {
    // Details stay in the server logs; the public response never leaks them.
    return Response.json({ status: "error", database: "unreachable" }, { status: 503 });
  }
  return Response.json({ status: "ok", database: "reachable", latencyMs: result.latencyMs });
}
