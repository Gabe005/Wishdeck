/**
 * Tag groups: the Steam tags that make a game count as "a strategy game", "a horror game"...
 * Names are Steam's own tag names, matched exactly. A game belongs to a group when any of
 * these is among its top TOP_TAGS tags (ADR 0034).
 */
export const TOP_TAGS = 7;

export const GROUPS = {
  strategy: [
    "Strategy",
    "Turn-Based Strategy",
    "Turn-Based Tactics",
    "Grand Strategy",
    "RTS",
    "4X",
    "Wargame",
  ],
  punishing: [
    "Souls-like",
    "Difficult",
    "Roguelike",
    "Roguelite",
    "Precision Platformer",
    "Bullet Hell",
  ],
  cozy: ["Farming Sim", "Life Sim", "Cozy", "Farming", "Relaxing", "Wholesome"],
  building: ["City Builder", "Automation", "Base Building", "Colony Sim", "Building", "Factory"],
  story: ["Story Rich", "RPG", "Visual Novel", "CRPG", "JRPG", "Choices Matter", "Narrative"],
  social: [
    "Multiplayer",
    "Online Co-Op",
    "Co-op",
    "PvP",
    "Massively Multiplayer",
    "Team-Based",
    "MMORPG",
  ],
  indie: ["Indie"],
  shooter: ["FPS", "Shooter", "Hero Shooter", "Battle Royale", "Competitive", "Looter Shooter"],
  horror: ["Horror", "Psychological Horror", "Survival Horror"],
  survival: ["Survival", "Open World Survival Craft", "Crafting"],
  puzzle: ["Puzzle", "Logic", "Puzzle Platformer", "Hidden Object"],
  racing: ["Racing", "Driving", "Automobile Sim", "Arcade Racing"],
  fighting: ["Fighting", "2D Fighter", "3D Fighter", "Beat 'em up", "Martial Arts"],
} as const satisfies Record<string, readonly string[]>;

export type GroupId = keyof typeof GROUPS;

export const GROUP_IDS = Object.keys(GROUPS) as GroupId[];

/** The groups a game belongs to, from its tags (most-applied first). */
export function groupsOf(tags: readonly string[]): Set<GroupId> {
  const top = new Set(tags.slice(0, TOP_TAGS));
  return new Set(GROUP_IDS.filter((g) => GROUPS[g].some((t) => top.has(t))));
}
