import { describe, expect, it } from "vitest";
import appdetailsFixture from "@/lib/steam/__fixtures__/appdetails.json";
import { parseRequirementsHtml, pickRequirements } from "@/lib/details/requirements";

// Real Steam responses, captured 2026-11-30.
const stardew = appdetailsFixture["413150"].data.pc_requirements as { minimum: string };
const eldenRing = appdetailsFixture["1245620"].data.pc_requirements as {
  minimum: string;
  recommended: string;
};

describe("pickRequirements", () => {
  it("uses the recommended list when the game has one (Elden Ring)", () => {
    const result = pickRequirements(eldenRing);
    expect(result?.level).toBe("recommended");
    expect(result?.items).toContainEqual({ label: "OS", value: "Windows 10/11" });
    expect(result?.items).toContainEqual({ label: "Memory", value: "16 GB RAM" });
  });

  it("falls back to minimum when there is no recommended list (Stardew Valley)", () => {
    const result = pickRequirements(stardew);
    expect(result?.level).toBe("minimum");
    expect(result?.items).toContainEqual({ label: "Memory", value: "2 GB RAM" });
  });

  it("returns null when Steam lists nothing", () => {
    expect(pickRequirements(null)).toBeNull();
    expect(pickRequirements({ minimum: "<strong>Minimum:</strong><br>" })).toBeNull();
  });
});

describe("parseRequirementsHtml", () => {
  it("keeps unlabelled lines instead of dropping them", () => {
    const rows = parseRequirementsHtml(eldenRing.recommended);
    expect(rows[0]).toEqual({
      label: null,
      value: "Requires a 64-bit processor and operating system",
    });
  });

  it("strips the '*' Steam puts after some labels, and the 'Minimum:' heading", () => {
    const rows = parseRequirementsHtml(stardew.minimum);
    expect(rows.find((r) => r.label === "OS")?.value).toBe("Windows Vista or greater");
    expect(rows.some((r) => /minimum/i.test(r.label ?? ""))).toBe(false);
  });

  it("handles lists separated by <br> only, and decodes entities", () => {
    expect(
      parseRequirementsHtml(
        "<strong>OS:</strong> Windows 10<br><strong>Storage:</strong> 2 GB &amp; up",
      ),
    ).toEqual([
      { label: "OS", value: "Windows 10" },
      { label: "Storage", value: "2 GB & up" },
    ]);
  });
});
