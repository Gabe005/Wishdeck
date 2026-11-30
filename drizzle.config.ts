import { existsSync } from "node:fs";
import { defineConfig } from "drizzle-kit";
import { withVerifiedSsl } from "./src/lib/db/connection-string";

// drizzle-kit doesn't read .env.local by itself. In CI the variables come from secrets instead.
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const directUrl = process.env.DATABASE_URL_UNPOOLED;
if (!directUrl) {
  throw new Error("DATABASE_URL_UNPOOLED is missing. Run `neon env pull` or set it in CI secrets.");
}

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/lib/db/schema.ts",
  out: "./drizzle",
  dbCredentials: {
    // Migrations use the DIRECT connection: Neon's pooler (PgBouncer, transaction mode)
    // can break the session-level features migration tools rely on. See ADR 0013.
    url: withVerifiedSsl(directUrl),
  },
  strict: true,
  verbose: true,
});
