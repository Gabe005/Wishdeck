import { describe, expect, it } from "vitest";
import { escapeLike } from "@/lib/onboarding/starter";

describe("escapeLike", () => {
  it("leaves ordinary text alone", () => {
    expect(escapeLike("witcher")).toBe("witcher");
  });

  it("escapes LIKE wildcards so they match literally", () => {
    expect(escapeLike("100%")).toBe("100\\%");
    expect(escapeLike("snake_case")).toBe("snake\\_case");
    expect(escapeLike("back\\slash")).toBe("back\\\\slash");
  });
});
