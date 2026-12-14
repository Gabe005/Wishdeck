/**
 * Our public address, for links that leave the app: a shared Gamer Type's preview image,
 * for one, which a chat app fetches from wherever the link points.
 *
 * APP_ORIGIN first (the address we chose, also the one Steam sign-in trusts: ADR 0026),
 * then the production address Vercel sets itself. Neither (a local build): undefined, and
 * Next.js falls back to localhost. Pure, and it doesn't use getServerEnv(), because the
 * root layout reads it at build time, when CI has no DATABASE_URL to validate.
 */
export function siteUrl(env: {
  APP_ORIGIN?: string;
  VERCEL_PROJECT_PRODUCTION_URL?: string;
}): URL | undefined {
  const origin =
    env.APP_ORIGIN ||
    (env.VERCEL_PROJECT_PRODUCTION_URL && `https://${env.VERCEL_PROJECT_PRODUCTION_URL}`);
  if (!origin) return undefined;
  try {
    return new URL(origin);
  } catch {
    return undefined; // a malformed APP_ORIGIN is reported by getServerEnv() at runtime
  }
}
