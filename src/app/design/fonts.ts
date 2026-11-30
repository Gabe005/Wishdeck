import {
  Anton,
  Archivo,
  Big_Shoulders,
  IBM_Plex_Mono,
  Instrument_Sans,
  JetBrains_Mono,
  Martian_Mono,
  Public_Sans,
} from "next/font/google";

/**
 * The three typeface pairings being compared on /design (ADR 0009, rule 3: a condensed
 * display face for titles, a sturdy sans-serif for text, a monospace for numbers).
 * Once one is chosen it moves to the root layout and the others are deleted.
 */

// "Poster": Chicago-poster condensed headlines, a civic sans, a typewriter-ish mono.
const bigShoulders = Big_Shoulders({
  subsets: ["latin"],
  axes: ["opsz"],
  variable: "--font-big-shoulders",
});
const publicSans = Public_Sans({ subsets: ["latin"], variable: "--font-public-sans" });
const plexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-plex-mono",
});

// "Arcade": heavy, punchy headlines; a crisp modern sans; a code mono.
const anton = Anton({ subsets: ["latin"], weight: "400", variable: "--font-anton" });
const instrumentSans = Instrument_Sans({ subsets: ["latin"], variable: "--font-instrument-sans" });
const jetbrainsMono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jetbrains-mono" });

// "Archive": one family (Archivo) squeezed for headlines and normal for text; a wide mono.
const archivo = Archivo({ subsets: ["latin"], axes: ["wdth"], variable: "--font-archivo" });
const martianMono = Martian_Mono({ subsets: ["latin"], variable: "--font-martian-mono" });

export const specimenFontVariables = [
  bigShoulders,
  publicSans,
  plexMono,
  anton,
  instrumentSans,
  jetbrainsMono,
  archivo,
  martianMono,
]
  .map((font) => font.variable)
  .join(" ");

export const PAIRINGS = [
  {
    id: "poster",
    name: "Poster",
    fonts: "Big Shoulders · Public Sans · IBM Plex Mono",
  },
  {
    id: "arcade",
    name: "Arcade",
    fonts: "Anton · Instrument Sans · JetBrains Mono",
  },
  {
    id: "archive",
    name: "Archive",
    fonts: "Archivo Condensed · Archivo · Martian Mono",
  },
] as const;

export type PairingId = (typeof PAIRINGS)[number]["id"];
