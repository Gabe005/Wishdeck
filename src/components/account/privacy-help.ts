import type { PrivacyIssue } from "@/lib/account/privacy";

/**
 * What to tell someone whose Steam data we couldn't read (ADR 0028). Each case gets its
 * own steps, because the fix differs: a public profile with private "Game details" (a
 * common setting) needs a different switch than a private profile. The setting names are
 * Steam's own labels, so people can find them on the page.
 */

/** Steam's privacy settings page; "my" resolves to whoever is logged in on Steam. */
export const STEAM_PRIVACY_URL = "https://steamcommunity.com/my/edit/settings";

export interface PrivacyHelp {
  title: string;
  why: string;
  steps: string[];
}

export const PRIVACY_HELP: Record<PrivacyIssue, PrivacyHelp> = {
  profile_private: {
    title: "Your Steam profile is private",
    why: "Steam only shares libraries from public profiles, so we couldn't see your games or your wishlist.",
    steps: [
      "Open your Steam privacy settings.",
      "Set “My profile” to Public.",
      "Set “Game details” to Public as well.",
      "Come back here and press Check again.",
    ],
  },
  library_hidden: {
    title: "Your game details are hidden",
    why: "Your profile is public, but “Game details” isn't, so Steam sent us an empty library. Many accounts are set up this way.",
    steps: [
      "Open your Steam privacy settings.",
      "Set “Game details” to Public.",
      "Come back here and press Check again.",
    ],
  },
  playtime_hidden: {
    title: "Your playtime is hidden",
    why: "We can see your games but not your hours, so the deck can't tell your favorites from games you never opened.",
    steps: [
      "Open your Steam privacy settings.",
      "Under “Game details”, untick “Always keep my total playtime private”.",
      "Come back here and press Check again.",
    ],
  },
  wishlist_hidden: {
    title: "Your Steam wishlist is hidden",
    why: "Without it, binder cards can't turn from Sent to On Steam.",
    steps: [
      "Open your Steam privacy settings.",
      "Make sure “Game details” is Public: Steam wishlists follow that setting.",
      "Come back here and press Check again.",
    ],
  },
};
