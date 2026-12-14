import { NextResponse, type NextRequest } from "next/server";
import { limitByIp } from "@/app/_lib/rate-limit";
import { currentUserId, startSession } from "@/app/_lib/session";
import { signInWithSteam } from "@/lib/account/sign-in";
import { getDb } from "@/lib/db";
import { callbackUrl, loginProblem, verifyLogin } from "@/lib/steam/openid";
import { originFor, takeLoginState, untrustedOrigin } from "../_state";

/**
 * GET /api/auth/steam/callback: step 2 of signing in (ADR 0026). Steam sends the browser
 * back here with a signed claim. Nothing in it is trusted until verifyLogin has checked
 * it locally AND Steam has confirmed the signature. Then: merge the guest (ADR 0025),
 * replace the session, and go to the import screen (ADR 0027).
 */
export async function GET(request: NextRequest) {
  const origin = originFor(request);
  if (!origin) return untrustedOrigin(request);
  const to = (path: string) => NextResponse.redirect(new URL(path, origin));
  // Rate limit (ADR 0038), before anything is asked of Steam or the database.
  if (await limitByIp("signin", request.headers)) return to("/import?problem=too_many");

  const state = await takeLoginState();
  if (!state) return to(`/import?problem=${loginProblem("no_state")}`);

  const result = await verifyLogin(request.nextUrl.searchParams, {
    expectedReturnTo: callbackUrl(origin, state),
  });
  if (!result.ok) {
    // The reason is logged for us; the person gets one of four plain messages.
    console.warn(`Steam sign-in refused: ${result.reason}`);
    return to(`/import?problem=${loginProblem(result.reason)}`);
  }

  const { userId, merged } = await signInWithSteam(getDb(), result.steamId, await currentUserId());
  await startSession(userId);
  return to(merged ? "/import?merged=1" : "/import");
}
