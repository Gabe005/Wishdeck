import type { GroupId } from "@/lib/gamer-type/groups";
import type { Features } from "@/lib/gamer-type/types";

/**
 * The rules (ADRs 0007, 0034). Each archetype scores a profile from 0 to 1; the engine picks
 * the highest, and priority breaks ties, so the more specific type wins: a shooter fan who
 * plays online is The Night-Shift Shooter before The Squad Leader. The copy is in copy.ts.
 */

/** Rises from 0 at `from` to 1 at `to`, flat outside. */
export function ramp(x: number, from: number, to: number): number {
  return Math.min(1, Math.max(0, (x - from) / (to - from)));
}

/** Most of a library's hours land in a few common groups, so a lead is 20% to 70%. */
const leads =
  (g: GroupId, from = 0.2, to = 0.7) =>
  (f: Features) =>
    ramp(f.groups[g], from, to);

interface Rule {
  priority: number;
  score: (f: Features) => number;
}

export const ARCHETYPES = {
  devotee: {
    priority: 100,
    // 0007: over 60% of all hours in one game. Needs playtime, so never a guest's type.
    score: (f) => (f.topGame ? ramp(f.topGame.share, 0.35, 0.65) : 0),
  },
  glutton: {
    priority: 90,
    // Punishing games, with the hours to show for it (a guest is judged on swipes alone).
    score: (f) => leads("punishing")(f) * (f.totalHours === null ? 1 : ramp(f.totalHours, 50, 300)),
  },
  horror: { priority: 85, score: leads("horror", 0.15, 0.5) },
  fighter: { priority: 80, score: leads("fighting", 0.15, 0.5) },
  racer: { priority: 80, score: leads("racing", 0.15, 0.5) },
  puzzler: { priority: 75, score: leads("puzzle", 0.15, 0.5) },
  homesteader: { priority: 75, score: leads("cozy") },
  architect: { priority: 70, score: leads("building") },
  survivalist: { priority: 65, score: leads("survival") },
  tactician: { priority: 65, score: leads("strategy") },
  shooter: { priority: 60, score: leads("shooter") },
  // RPG and Story Rich sit on a huge share of Steam, so the bar is higher.
  lore: { priority: 50, score: leads("story", 0.35, 0.8) },
  indie: {
    priority: 45,
    // Mostly indie, and the games are small: the typical one has thousands of reviews, not
    // tens of thousands.
    score: (f) =>
      leads("indie", 0.4, 0.8)(f) *
      (f.medianReviewCount === null
        ? 0
        : 1 - ramp(Math.log10(f.medianReviewCount), Math.log10(3_000), Math.log10(50_000))),
  },
  // Multiplayer tags are everywhere, so most hours must go there.
  squad: { priority: 40, score: leads("social", 0.35, 0.8) },
} satisfies Record<string, Rule>;

/** The Tourist is not scored: it is what you are when nothing else reaches MIN_PRIMARY. */
export type ArchetypeId = keyof typeof ARCHETYPES | "tourist";
export const MIN_PRIMARY = 0.35;

export const MODIFIERS = {
  backlogDragon: {
    priority: 60,
    score: (f) =>
      f.backlogRatio === null || (f.librarySize ?? 0) < 20 ? 0 : ramp(f.backlogRatio, 0.4, 0.7),
  },
  bargainHunter: {
    priority: 50,
    score: (f) => (f.wantDeals.known < 5 ? 0 : ramp(f.wantDeals.share, 0.35, 0.65)),
  },
  retroSoul: {
    priority: 40,
    // A typical game from 2014 scores 0; from 2008 or earlier, 1.
    score: (f) => (f.medianReleaseYear === null ? 0 : ramp(2014 - f.medianReleaseYear, 0, 6)),
  },
  contrarian: { priority: 30, score: (f) => ramp(f.mixedShare, 0.15, 0.4) },
  hardToPlease: {
    priority: 20,
    score: (f) => (f.swipes.count < 30 ? 0 : 1 - ramp(f.swipes.rightRate, 0.1, 0.25)),
  },
  easilyDelighted: {
    priority: 20,
    score: (f) => (f.swipes.count < 30 ? 0 : ramp(f.swipes.rightRate, 0.55, 0.8)),
  },
} satisfies Record<string, Rule>;

export type ModifierId = keyof typeof MODIFIERS;
export const MIN_MODIFIER = 0.5;
