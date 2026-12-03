import { describe, expect, it } from "vitest";
import { classify, privacyIssues, type ImportReport } from "@/lib/account/privacy";

const counts = {
  ownedCount: 0,
  ownedInCatalog: 0,
  playtimeMinutes: 0,
  wishlistCount: 0,
  newlyConfirmed: 0,
};
const report = (parts: ReturnType<typeof classify>): ImportReport => ({ ...parts, ...counts });

describe("classify", () => {
  it("reads a fully public profile", () => {
    expect(classify({ visibility: 3, playtimes: [0, 120, 0], wishlistCount: 4 })).toEqual({
      profile: "public",
      library: "visible",
      playtime: "visible", // some zeros are normal: 138 of 375 in the spike
      wishlist: "visible",
    });
  });

  it("treats friends-only (2) and private (1) as not public", () => {
    expect(classify({ visibility: 2, playtimes: null, wishlistCount: null }).profile).toBe(
      "not_public",
    );
    expect(classify({ visibility: 1, playtimes: null, wishlistCount: null }).profile).toBe(
      "not_public",
    );
  });

  it("tells a hidden library from an empty one", () => {
    expect(classify({ visibility: 3, playtimes: null, wishlistCount: null }).library).toBe(
      "hidden",
    );
    expect(classify({ visibility: 3, playtimes: [], wishlistCount: 0 }).library).toBe("empty");
  });

  it("calls playtime hidden only when every game shows 0 minutes", () => {
    expect(classify({ visibility: 3, playtimes: [0, 0, 0], wishlistCount: 0 }).playtime).toBe(
      "hidden",
    );
    expect(classify({ visibility: 3, playtimes: [], wishlistCount: 0 }).playtime).toBe("visible");
  });
});

describe("privacyIssues", () => {
  it("says nothing before the first import, or when all is readable", () => {
    expect(privacyIssues(null)).toEqual([]);
    expect(
      privacyIssues(report(classify({ visibility: 3, playtimes: [60], wishlistCount: 1 }))),
    ).toEqual([]);
  });

  it("names only the root cause when the profile is private", () => {
    expect(
      privacyIssues(report(classify({ visibility: 2, playtimes: null, wishlistCount: null }))),
    ).toEqual(["profile_private"]);
  });

  it("names Game details (not the wishlist) when the library is hidden", () => {
    expect(
      privacyIssues(report(classify({ visibility: 3, playtimes: null, wishlistCount: null }))),
    ).toEqual(["library_hidden"]);
  });

  it("names the finer settings together", () => {
    expect(
      privacyIssues(report(classify({ visibility: 3, playtimes: [0, 0], wishlistCount: null }))),
    ).toEqual(["playtime_hidden", "wishlist_hidden"]);
  });

  it("an empty library is not a privacy problem", () => {
    expect(
      privacyIssues(report(classify({ visibility: 3, playtimes: [], wishlistCount: 0 }))),
    ).toEqual([]);
  });
});
