/**
 * What a Steam import could read, and what to tell the person about anything it couldn't
 * (ADR 0028). Pure functions: the rules live here, the copy in the import screen.
 *
 * Steam hides things in layers, and each layer fails differently (docs/steam-api.md):
 * - "My profile" not public: GetPlayerSummaries says communityvisibilitystate 1 or 2.
 * - "Game details" not public: GetOwnedGames answers `{}`, with no error, even when the
 *   profile itself is public. Wishlists follow this setting too.
 * - "Always keep my total playtime private": games come back, every one at 0 minutes.
 * - Wishlist unreadable: GetWishlistItemCount answers `{}` instead of `{ count }`.
 */

/** Steam's communityvisibilitystate for a public profile. 1 = private, 2 = friends only. */
export const PUBLIC_PROFILE = 3;

export interface ImportReport {
  profile: "public" | "not_public";
  /** "empty" = readable, but no games. */
  library: "visible" | "hidden" | "empty";
  /** "hidden" when every game shows 0 minutes. Meaningless unless the library is visible. */
  playtime: "visible" | "hidden";
  wishlist: "visible" | "hidden";
  /** Games in the library, and how many of them are in our catalog. */
  ownedCount: number;
  ownedInCatalog: number;
  playtimeMinutes: number;
  wishlistCount: number;
  /** Binder cards this import found on the Steam wishlist for the first time. */
  newlyConfirmed: number;
}

export type PrivacyIssue =
  "profile_private" | "library_hidden" | "playtime_hidden" | "wishlist_hidden";

export interface Readability {
  /** communityvisibilitystate from GetPlayerSummaries. */
  visibility: number;
  /** Null when Steam hid the library; otherwise each game's lifetime minutes. */
  playtimes: number[] | null;
  /** Null when Steam hid the wishlist; otherwise how many games are on it. */
  wishlistCount: number | null;
}

export function classify({ visibility, playtimes, wishlistCount }: Readability) {
  const library: ImportReport["library"] =
    playtimes === null ? "hidden" : playtimes.length === 0 ? "empty" : "visible";
  return {
    profile: visibility === PUBLIC_PROFILE ? "public" : "not_public",
    library,
    playtime:
      library === "visible" && playtimes!.every((minutes) => minutes === 0) ? "hidden" : "visible",
    wishlist: wishlistCount === null ? "hidden" : "visible",
  } satisfies Pick<ImportReport, "profile" | "library" | "playtime" | "wishlist">;
}

/**
 * What to tell the person, most fundamental first. A private profile hides everything
 * under it, so it's the only thing worth saying until it's fixed; then Game details,
 * which also hides the wishlist; then the two finer settings.
 */
export function privacyIssues(report: ImportReport | null): PrivacyIssue[] {
  if (!report) return [];
  if (report.profile === "not_public") return ["profile_private"];
  if (report.library === "hidden") return ["library_hidden"];
  const issues: PrivacyIssue[] = [];
  if (report.library === "visible" && report.playtime === "hidden") issues.push("playtime_hidden");
  if (report.wishlist === "hidden") issues.push("wishlist_hidden");
  return issues;
}
