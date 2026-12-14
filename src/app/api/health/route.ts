import { connection } from "next/server";
import { limitByIp, tooManyRequests } from "@/app/_lib/rate-limit";
import { checkDatabase } from "@/lib/db/health";

/**
 * GET /api/health → 200 when the app can reach the database, 503 when it can't.
 * Used to check a deploy at a glance, and later by uptime monitoring. 429 when asked more
 * than the rate limit allows (ADR 0038).
 */
export async function GET(request: Request) {
  // With Cache Components on, a GET handler can be prerendered at build time.
  // connection() marks this one as request-time only: a health check must be live.
  await connection();
  const slow = await limitByIp("health", request.headers);
  if (slow) return tooManyRequests(slow);

  const result = await checkDatabase();
  if (!result.ok) {
    // Details stay in the server logs; the public response never leaks them.
    return Response.json({ status: "error", database: "unreachable" }, { status: 503 });
  }
  return Response.json({ status: "ok", database: "reachable", latencyMs: result.latencyMs });
}
