import type { Rarity } from "@/lib/cards/card";
import { MIN_SWIPES } from "@/lib/gamer-type/features";

/**
 * Collector progression (ADR 0020): XP for swiping, levels with titles, and achievements.
 * Pure functions only, so the rules are easy to test and easy to explain.
 */

export type Direction = "want" | "pass";

/** XP per swipe. Wanting is worth more than passing; a Holo (hidden gem) adds a bonus. */
export const XP = { pass: 1, want: 3, holoBonus: 2 } as const;

export function xpForSwipe(direction: Direction, rarity: Rarity): number {
  return XP[direction] + (rarity === "holo" ? XP.holoBonus : 0);
}

/**
 * Level n starts at 20 × (1 + 2 + ... + (n-1)) XP: 0, 20, 60, 120, 200, 300...
 * Each level takes 20 XP more than the last, so early levels come fast and later ones
 * mean something.
 */
export function xpToReach(level: number): number {
  return (20 * (level - 1) * level) / 2;
}

const TITLES = [
  "Drifter",
  "Rookie Collector",
  "Collector I",
  "Collector II",
  "Collector III",
  "Curator",
  "Archivist",
  "Vault Keeper",
  "Legend",
] as const;

export interface LevelInfo {
  level: number;
  title: string;
  /** XP earned inside the current level, and XP the level takes. */
  into: number;
  span: number;
  /** 0..1 progress toward the next level. */
  progress: number;
}

export function levelFor(xp: number): LevelInfo {
  let level = 1;
  while (xp >= xpToReach(level + 1)) level++;
  const floor = xpToReach(level);
  const span = xpToReach(level + 1) - floor;
  return {
    level,
    title: TITLES[Math.min(level, TITLES.length) - 1]!,
    into: xp - floor,
    span,
    progress: (xp - floor) / span,
  };
}

/** What the achievement rules look at, computed from a person's swipes. */
export interface SwipeStats {
  swipes: number;
  wants: number;
  passes: number;
  holoWants: number;
  freeWants: number;
  bigDiscountWants: number;
  /** The swipe that just happened was between midnight and 4 a.m., their local time. */
  nightSwipe: boolean;
}

export interface Achievement {
  id: string;
  title: string;
  description: string;
  unlocked: (stats: SwipeStats) => boolean;
}

export const ACHIEVEMENTS: Achievement[] = [
  {
    id: "first-pick",
    title: "First Pick",
    description: "Put your first game on the want list",
    unlocked: (s) => s.wants >= 1,
  },
  {
    id: "holo-pull",
    title: "Holo Pull",
    description: "Want a Holo: one of the least-reviewed gems",
    unlocked: (s) => s.holoWants >= 1,
  },
  {
    id: "wishful-thinker",
    title: "Wishful Thinker",
    description: "Want 10 games",
    unlocked: (s) => s.wants >= 10,
  },
  {
    // Milestone 5: enough swipes for a provisional Gamer Type (ADR 0034).
    id: "read-the-room",
    title: "Read the Room",
    description: `Swipe ${MIN_SWIPES} cards: your Gamer Type is ready. Tap your level to see it`,
    unlocked: (s) => s.swipes >= MIN_SWIPES,
  },
  {
    id: "deck-diver",
    title: "Deck Diver",
    description: "Swipe through 50 cards",
    unlocked: (s) => s.swipes >= 50,
  },
  {
    id: "shuffle-master",
    title: "Shuffle Master",
    description: "Swipe through 250 cards",
    unlocked: (s) => s.swipes >= 250,
  },
  {
    id: "tough-crowd",
    title: "Tough Crowd",
    description: "Pass on 50 games",
    unlocked: (s) => s.passes >= 50,
  },
  {
    id: "bargain-hunter",
    title: "Bargain Hunter",
    description: "Want a game that's 75% off or more",
    unlocked: (s) => s.bigDiscountWants >= 1,
  },
  {
    id: "free-spirit",
    title: "Free Spirit",
    description: "Want 3 free-to-play games",
    unlocked: (s) => s.freeWants >= 3,
  },
  {
    id: "night-owl",
    title: "Night Owl",
    description: "Swipe between midnight and 4 a.m.",
    unlocked: (s) => s.nightSwipe,
  },
];

/** Achievements these stats unlock that the person doesn't have yet. */
export function newlyUnlocked(stats: SwipeStats, alreadyHave: ReadonlySet<string>): Achievement[] {
  return ACHIEVEMENTS.filter((a) => !alreadyHave.has(a.id) && a.unlocked(stats));
}
