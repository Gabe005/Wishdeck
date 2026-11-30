import { connection } from "next/server";
import { getGameDetails } from "@/lib/details/details";

/**
 * GET /api/games/:appid/details: what the swipe-up sheet shows (ADR 0016).
 * 200 with details, 400 for a malformed ID, 404 for a game not in the catalog.
 */
export async function GET(_request: Request, ctx: RouteContext<"/api/games/[appid]/details">) {
  await connection();
  const { appid } = await ctx.params;
  const id = Number(appid);
  if (!Number.isInteger(id) || id <= 0) {
    return Response.json({ error: "appid must be a positive whole number" }, { status: 400 });
  }

  const details = await getGameDetails(id);
  if (!details) return Response.json({ error: "Not in the catalog" }, { status: 404 });

  return Response.json(details, {
    headers: {
      // Shared caches (Vercel's CDN) may keep it for an hour and serve it stale for a day
      // while refreshing. Partial results (Steam was unreachable) aren't cached by the CDN.
      "Cache-Control": details.partial
        ? "no-store"
        : "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400",
    },
  });
}
