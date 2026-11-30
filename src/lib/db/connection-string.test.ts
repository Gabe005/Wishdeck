import { describe, expect, it } from "vitest";
import { withVerifiedSsl } from "@/lib/db/connection-string";

describe("withVerifiedSsl", () => {
  it("upgrades Neon's sslmode=require to verify-full and keeps other parameters", () => {
    const result = new URL(
      withVerifiedSsl(
        "postgresql://u:p@ep-x-pooler.us-east-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require",
      ),
    );
    expect(result.searchParams.get("sslmode")).toBe("verify-full");
    expect(result.searchParams.get("channel_binding")).toBe("require");
    expect(result.username).toBe("u");
  });

  it("adds verify-full when no sslmode is given", () => {
    expect(new URL(withVerifiedSsl("postgresql://u:p@host/db")).searchParams.get("sslmode")).toBe(
      "verify-full",
    );
  });

  it("leaves an explicit sslmode=disable alone (e.g. a local test database)", () => {
    expect(withVerifiedSsl("postgresql://u:p@localhost/db?sslmode=disable")).toContain(
      "sslmode=disable",
    );
  });
});
