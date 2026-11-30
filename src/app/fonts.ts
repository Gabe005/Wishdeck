import { Big_Shoulders, IBM_Plex_Mono, Public_Sans } from "next/font/google";

/**
 * Wishdeck's typefaces: the "Poster" pairing, chosen on /design in Milestone 2 (ADR 0009,
 * rule 3: a condensed display face, a sturdy sans-serif, a monospace for numbers).
 * globals.css maps these onto --font-display, --font-sans and --font-mono.
 */

/** Condensed, Chicago-poster headlines. The opsz axis lets large sizes use the display cut. */
const bigShoulders = Big_Shoulders({
  subsets: ["latin"],
  axes: ["opsz"],
  variable: "--font-big-shoulders",
});

/** Body text: plain, sturdy, very readable at small sizes. */
const publicSans = Public_Sans({ subsets: ["latin"], variable: "--font-public-sans" });

/** Numbers, serials, tags. */
const plexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-plex-mono",
});

export const fontVariables = [bigShoulders, publicSans, plexMono].map((f) => f.variable).join(" ");
