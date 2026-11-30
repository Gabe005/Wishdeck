/**
 * Neon's connection strings say `sslmode=require`. Today node-postgres treats that as
 * `verify-full` (encrypt AND check the server's certificate), but it warns that its next
 * major version will switch to libpq's weaker meaning (encrypt, but don't verify).
 *
 * Pinning `verify-full` keeps today's strict behavior after that upgrade, and silences the
 * warning. Neon's certificates are publicly trusted, so full verification works.
 */
export function withVerifiedSsl(connectionString: string): string {
  const url = new URL(connectionString);
  const mode = url.searchParams.get("sslmode");
  if (mode === null || mode === "require" || mode === "prefer" || mode === "verify-ca") {
    url.searchParams.set("sslmode", "verify-full");
  }
  return url.toString();
}
