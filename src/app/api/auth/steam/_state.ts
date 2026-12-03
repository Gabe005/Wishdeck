import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { getServerEnv } from "@/lib/env";
import { trustedOrigin } from "@/lib/steam/openid";

/**
 * The one-time `state` that ties a Steam login to the browser that started it (ADR 0026).
 * It rides inside return_to, which Steam signs, and in a short-lived cookie. A login
 * started in another browser (say, an attacker's, sent to you as a link) carries a
 * different state, so it's refused: you can't be signed into someone else's account.
 */

const STATE_COOKIE = "wd_steam_state";
const STATE_PATH = "/api/auth/steam";

export async function newLoginState(): Promise<string> {
  const state = randomBytes(16).toString("base64url");
  (await cookies()).set(STATE_COOKIE, state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax", // sent on the top-level redirect back from Steam
    path: STATE_PATH, // only our two sign-in routes ever see it
    maxAge: 10 * 60, // a login takes seconds; ten minutes is generous
  });
  return state;
}

/** Read and forget the state: each one works once. */
export async function takeLoginState(): Promise<string | null> {
  const jar = await cookies();
  const state = jar.get(STATE_COOKIE)?.value ?? null;
  jar.delete({ name: STATE_COOKIE, path: STATE_PATH });
  return state;
}

/**
 * The origin the browser used. Read from the Host header, because Next.js reports every
 * loopback address as "localhost" in request.url and nextUrl: a browser on 127.0.0.1 would
 * be sent back from Steam to localhost, where its state cookie doesn't exist. The header is
 * the client's word, so it only ever counts once trustedOrigin has matched it against our
 * own configured addresses.
 */
function browserOrigin(request: Request): string {
  const url = new URL(request.url);
  const first = (name: string) => request.headers.get(name)?.split(",")[0]?.trim();
  const host = first("x-forwarded-host") ?? first("host") ?? url.host;
  const protocol = first("x-forwarded-proto") ?? url.protocol.replace(":", "");
  return `${protocol}://${host}`;
}

/** Our origin, if this request came to an address we trust (see trustedOrigin). */
export function originFor(request: Request): string | null {
  return trustedOrigin(browserOrigin(request), {
    ...getServerEnv(),
    NODE_ENV: process.env.NODE_ENV,
  });
}

/** The answer when a sign-in arrives at an address we don't trust: see APP_ORIGIN. */
export function untrustedOrigin(request: Request): Response {
  console.warn(
    `Steam sign-in refused for untrusted origin ${browserOrigin(request)}: set APP_ORIGIN.`,
  );
  return new Response("Sign-in isn't available at this address.", { status: 400 });
}
