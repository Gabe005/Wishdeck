import { z } from "zod";

/**
 * Every environment variable the server reads, validated in one place.
 *
 * App code calls getServerEnv() instead of touching process.env directly. A missing or
 * malformed value then fails immediately with a message that says how to fix it, instead
 * of surfacing later as a confusing error deep inside a database query.
 *
 * None of these names start with NEXT_PUBLIC_, so Next.js never sends them to the browser.
 */
const serverEnvSchema = z.object({
  DATABASE_URL: z
    .string({
      error:
        "DATABASE_URL is missing. Run `neon deploy`, or copy it from the Neon console into .env.local.",
    })
    .regex(
      /^postgres(ql)?:\/\//,
      "DATABASE_URL must be a Postgres connection string (postgresql://...).",
    ),

  // Needed from Milestone 3 (Steam sign-in imports). Optional until then.
  // An empty value (e.g. `STEAM_API_KEY=` copied from .env.example) counts as "not set".
  STEAM_API_KEY: z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.string().min(1).optional(),
  ),

  // Our public address, e.g. https://wishdeck-app.vercel.app (Milestone 3). Steam sign-in
  // refuses any other origin in production (ADR 0026). Optional on Vercel, which sets the
  // VERCEL_* host names below itself; not needed for the local dev server.
  APP_ORIGIN: z.preprocess(
    (value) => (value === "" ? undefined : value),
    z
      .url({
        protocol: /^https?$/,
        error: "APP_ORIGIN must be a URL like https://wishdeck-app.vercel.app",
      })
      .optional(),
  ),
  VERCEL_PROJECT_PRODUCTION_URL: z.string().optional(),
  VERCEL_BRANCH_URL: z.string().optional(),
  VERCEL_URL: z.string().optional(),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

/** Validate a set of environment variables. Pure, so it's easy to unit test. */
export function parseServerEnv(source: Record<string, string | undefined>): ServerEnv {
  const result = serverEnvSchema.safeParse(source);
  if (!result.success) {
    const problems = result.error.issues.map((issue) => `  - ${issue.message}`).join("\n");
    throw new Error(`Invalid server environment:\n${problems}`);
  }
  return result.data;
}

let cached: ServerEnv | undefined;

/** The validated environment for this process (checked once, then cached). */
export function getServerEnv(): ServerEnv {
  cached ??= parseServerEnv(process.env);
  return cached;
}
