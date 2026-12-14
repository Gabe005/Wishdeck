import { NextResponse, type NextRequest } from "next/server";
import { limitByIp } from "@/app/_lib/rate-limit";
import { callbackUrl, steamLoginUrl } from "@/lib/steam/openid";
import { newLoginState, originFor, untrustedOrigin } from "./_state";

/**
 * GET /api/auth/steam: step 1 of signing in (ADR 0026). Remember a one-time state in a
 * cookie, then send the browser to Steam's own login page. We never see the password.
 */
export async function GET(request: NextRequest) {
  const origin = originFor(request);
  if (!origin) return untrustedOrigin(request);
  // Rate limit (ADR 0038): a browser lands on the import screen's plain message.
  if (await limitByIp("signin", request.headers)) {
    return NextResponse.redirect(new URL("/import?problem=too_many", origin));
  }

  const state = await newLoginState();
  return NextResponse.redirect(
    steamLoginUrl({ returnTo: callbackUrl(origin, state), realm: origin }),
  );
}
