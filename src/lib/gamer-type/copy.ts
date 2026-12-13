import type { ArchetypeId, ModifierId } from "@/lib/gamer-type/archetypes";
import type { GroupId } from "@/lib/gamer-type/groups";
import type { Features, GamerType } from "@/lib/gamer-type/types";

/**
 * The words (ADR 0007): hand-written, with real stats filled in. Typed templates (ADR 0034):
 * every archetype and modifier must have copy, and a template can only use stats that exist.
 */

interface ArchetypeCopy {
  name: string;
  tagline: string;
  body: (f: Features) => string;
}

interface ModifierCopy {
  name: string;
  line: (f: Features) => string;
}

export const pct = (x: number) => `${Math.round(x * 100)}%`;
export const hrs = (h: number) =>
  `${Math.round(h).toLocaleString("en-US")} hour${Math.round(h) === 1 ? "" : "s"}`;

/** "62% of your hours go" for a library, "62% of your right swipes went" for a guest. */
function lead(f: Features, g: GroupId): string {
  return f.source === "library"
    ? `${pct(f.groups[g])} of your hours go`
    : `${pct(f.groups[g])} of your right swipes went`;
}

const list = (xs: string[]) =>
  xs.length <= 1 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`;

export const ARCHETYPE_COPY: Record<ArchetypeId, ArchetypeCopy> = {
  devotee: {
    name: "The One-Game Devotee",
    tagline: "Has a type. The type is one game.",
    body: (f) =>
      `${f.topGame?.name ?? "One game"} has eaten ${hrs(f.topGame?.hours ?? 0)} of your life, ` +
      `${pct(f.topGame?.share ?? 0)} of everything you've played. You'd do it again. You are doing it again.`,
  },
  glutton: {
    name: "The Glutton for Punishment",
    tagline: "Died 400 times. Calls it a good evening.",
    body: (f) =>
      f.totalHours === null
        ? `${lead(f, "punishing")} to games built to hurt you. You saw the difficulty warning and swiped right harder.`
        : `${lead(f, "punishing")} to games built to hurt you, out of ${hrs(f.totalHours)} in total. Your controller has seen things.`,
  },
  horror: {
    name: "The Horror Connoisseur",
    tagline: "Plays with the lights off. On purpose.",
    body: (f) =>
      `${lead(f, "horror")} to horror. Most people play these once, through their fingers. You've made it a hobby.`,
  },
  fighter: {
    name: "The Frame-Data Fiend",
    tagline: "Knows exactly how long that kick takes.",
    body: (f) =>
      `${lead(f, "fighting")} to fighting games. You've lost to a stranger at 2 a.m. and pressed Rematch before the screen faded.`,
  },
  racer: {
    name: "The Speed Demon",
    tagline: "Brakes are a suggestion.",
    body: (f) =>
      `${lead(f, "racing")} to racing and driving. You know every corner of tracks that don't exist.`,
  },
  puzzler: {
    name: "The Puzzle Monk",
    tagline: "Will not look up the answer. Will not.",
    body: (f) =>
      `${lead(f, "puzzle")} to puzzle games. The solution is always obvious, after twenty minutes of staring at it.`,
  },
  homesteader: {
    name: "The Cozy Homesteader",
    tagline: "Has a 40-hour plan for one turnip.",
    body: (f) =>
      `${lead(f, "cozy")} to farms, villages and gentle routines. Somewhere, a pixel chicken considers you family.`,
  },
  architect: {
    name: "The Architect",
    tagline: "The factory isn't optimal. Yet.",
    body: (f) =>
      `${lead(f, "building")} to building things that build other things. You've torn down the same factory four times, and it's still not right.`,
  },
  survivalist: {
    name: "The Survivalist",
    tagline: "Has punched a tree for wood. Several times.",
    body: (f) =>
      `${lead(f, "survival")} to survival games. You've starved, frozen and been eaten, and every time you built a better shack.`,
  },
  tactician: {
    name: "The Tactician",
    tagline: "Thinks three turns ahead. Also about lunch.",
    body: (f) =>
      `${lead(f, "strategy")} to strategy games. You have never once clicked End Turn without checking everything twice.`,
  },
  shooter: {
    name: "The Night-Shift Shooter",
    tagline: "Clocks in at 10 p.m. Clocks out at 'one more'.",
    body: (f) =>
      `${lead(f, "shooter")} to shooters. Your reaction time is excellent. Your sleep schedule is not.`,
  },
  lore: {
    name: "The Lore Archaeologist",
    tagline: "Reads every note on every desk.",
    body: (f) =>
      `${lead(f, "story")} to stories, RPGs and visual novels. You read the codex entries most players skip, and you don't regret a word.`,
  },
  indie: {
    name: "The Indie Scout",
    tagline: "Liked it before it had reviews.",
    body: (f) =>
      `${lead(f, "indie")} to indie games, and the typical one has ${(f.medianReviewCount ?? 0).toLocaleString("en-US")} reviews. ` +
      `You've definitely said "you won't have heard of it."`,
  },
  squad: {
    name: "The Squad Leader",
    tagline: "The one who says 'one more'.",
    body: (f) =>
      `${lead(f, "social")} to games with other people in them. Your friends' Friday nights are not entirely their own.`,
  },
  tourist: {
    name: "The Tourist",
    tagline: "A bit of everything, thanks.",
    body: (f) =>
      `No genre owns you. Your top tags right now are ${list(f.topTags.map((t) => t.name))}, ` +
      `and next month they'll be different.`,
  },
};

export const MODIFIER_COPY: Record<ModifierId, ModifierCopy> = {
  backlogDragon: {
    name: "Backlog Dragon",
    line: (f) =>
      `${f.backlogCount ?? 0} of your ${f.librarySize ?? 0} games have under an hour played. You're not hoarding. You're curating.`,
  },
  bargainHunter: {
    name: "Bargain Hunter",
    line: (f) =>
      `${pct(f.wantDeals.share)} of your want list is free or on sale. Full price is for other people.`,
  },
  retroSoul: {
    name: "Retro Soul",
    line: (f) =>
      `The typical game you play came out in ${f.medianReleaseYear ?? "the before times"}. They don't make them like that any more, and you have proof.`,
  },
  contrarian: {
    name: "Contrarian",
    line: (f) =>
      `${pct(f.mixedShare)} of your time goes to games Steam rates Mixed or worse. The reviews are wrong, and you've said so.`,
  },
  hardToPlease: {
    name: "Hard to Please",
    line: (f) =>
      `You've swiped right on ${pct(f.swipes.rightRate)} of ${f.swipes.count} cards. The deck is doing its best.`,
  },
  easilyDelighted: {
    name: "Easily Delighted",
    line: (f) =>
      `You've swiped right on ${pct(f.swipes.rightRate)} of ${f.swipes.count} cards. Your want list has a want list.`,
  },
};

export interface Stat {
  value: string;
  label: string;
}

/** The three numbers printed on the card: from playtime for a library, swipes for a guest. */
export function cardStats(f: Features): Stat[] {
  const top = f.topTags[0];
  const topStat: Stat[] = top ? [{ value: pct(top.share), label: `in ${top.name}` }] : [];
  if (f.source === "library") {
    return [
      { value: Math.round(f.totalHours ?? 0).toLocaleString("en-US"), label: "hours played" },
      { value: (f.librarySize ?? 0).toLocaleString("en-US"), label: "games owned" },
      ...topStat,
    ];
  }
  return [
    { value: f.swipes.count.toLocaleString("en-US"), label: "cards swiped" },
    { value: pct(f.swipes.rightRate), label: "swiped right" },
    ...topStat,
  ];
}

/**
 * "How this was worked out": the closest types and how strongly each matched, from 0 to
 * 100. The Tourist has no score of its own (it's the fallback), so it never appears here.
 */
export function closestTypes(type: GamerType, count = 3) {
  return type.ranked
    .filter((r) => r.score > 0)
    .slice(0, count)
    .map((r) => ({ name: ARCHETYPE_COPY[r.id].name, match: Math.round(r.score * 100) }));
}

/** The words for a picked type, ready for the card. */
export function describe(type: GamerType) {
  const a = ARCHETYPE_COPY[type.primary];
  const m = type.modifier ? MODIFIER_COPY[type.modifier] : null;
  return {
    name: a.name,
    tagline: a.tagline,
    body: a.body(type.features),
    modifier: m ? { name: m.name, line: m.line(type.features) } : null,
    provisional: type.provisional,
    stats: cardStats(type.features),
    topTags: type.features.topTags.map((t) => t.name),
  };
}

/** "Ada's", "Charles'": whose card it is, from their Steam name. */
export function possessive(name: string | null): string {
  const n = name?.trim();
  if (!n) return "A player's";
  return /s$/i.test(n) ? `${n}'` : `${n}'s`;
}

/** A type's number in the set, printed in the card's foot: "Type 07 / 15". */
export function serialOf(id: ArchetypeId) {
  const ids = Object.keys(ARCHETYPE_COPY);
  return { index: ids.indexOf(id) + 1, of: ids.length };
}

/** Everything the player card shows: plain data, so it can cross from server to browser. */
export type Described = ReturnType<typeof describe>;
