import { GROUP_IDS, groupsOf, TOP_TAGS, type GroupId } from "@/lib/gamer-type/groups";
import type { Features, GamerInput } from "@/lib/gamer-type/types";

/** Below this many played hours, a library says too little; swipes are used instead. */
export const MIN_LIBRARY_HOURS = 10;
/** A guest's provisional type needs this many swipes (ADR 0007). */
export const MIN_SWIPES = 30;
/** Under an hour played counts as backlog. */
export const BACKLOG_MINUTES = 60;
/** Steam's "Mixed" starts below 70% positive. */
export const MIXED_BELOW_PCT = 70;

/**
 * The stats a Gamer Type is picked from. Uses the library when it holds at least
 * MIN_LIBRARY_HOURS; otherwise right swipes, once there are MIN_SWIPES swipes; otherwise
 * null: not enough to say anything yet.
 */
export function extractFeatures(input: GamerInput): Features | null {
  const swipeCount = input.wants.length + input.passes.length;
  const swipes = {
    count: swipeCount,
    rightRate: swipeCount ? input.wants.length / swipeCount : 0,
  };
  const playedMinutes = sum(input.library.map((g) => g.minutes));
  const wantDeals = dealsOf(input);

  // Each game and how much it weighs: hours for a library, 1 per right swipe for a guest.
  let source: Features["source"];
  let weighted: { appid: number; weight: number }[];
  if (playedMinutes >= MIN_LIBRARY_HOURS * 60) {
    source = "library";
    weighted = input.library
      .filter((g) => g.minutes > 0)
      .map((g) => ({ appid: g.appid, weight: g.minutes / 60 }));
  } else if (swipeCount >= MIN_SWIPES) {
    source = "swipes";
    weighted = input.wants.map((appid) => ({ appid, weight: 1 }));
  } else {
    return null;
  }

  const known = weighted.flatMap((w) => {
    const facts = input.facts.get(w.appid);
    return facts ? [{ ...w, facts }] : [];
  });
  const taggedWeight = sum(known.map((k) => k.weight));

  const groupWeight = Object.fromEntries(GROUP_IDS.map((g) => [g, 0])) as Record<GroupId, number>;
  const tagWeight = new Map<string, number>();
  for (const k of known) {
    for (const g of groupsOf(k.facts.tags)) groupWeight[g] += k.weight;
    for (const tag of k.facts.tags.slice(0, TOP_TAGS))
      tagWeight.set(tag, (tagWeight.get(tag) ?? 0) + k.weight);
  }
  const share = (w: number) => (taggedWeight ? w / taggedWeight : 0);

  const topTags = [...tagWeight]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 3)
    .map(([name, w]) => ({ name, share: share(w) }));

  const library = source === "library" ? libraryStats(input, playedMinutes) : null;

  return {
    source,
    taggedWeight,
    coverage: source === "library" ? taggedWeight / (playedMinutes / 60) : 1,
    groups: Object.fromEntries(GROUP_IDS.map((g) => [g, share(groupWeight[g])])) as Record<
      GroupId,
      number
    >,
    topTags,
    totalHours: library?.totalHours ?? null,
    librarySize: library?.librarySize ?? null,
    backlogCount: library?.backlogCount ?? null,
    backlogRatio: library?.backlogRatio ?? null,
    topGame: library?.topGame ?? null,
    medianReleaseYear: weightedMedian(
      known.flatMap((k) =>
        k.facts.releaseYear === null ? [] : [{ value: k.facts.releaseYear, weight: k.weight }],
      ),
    ),
    medianReviewCount: weightedMedian(
      known.map((k) => ({ value: k.facts.reviewCount, weight: k.weight })),
    ),
    mixedShare: share(
      sum(known.filter((k) => k.facts.reviewPct < MIXED_BELOW_PCT).map((k) => k.weight)),
    ),
    wantDeals,
    swipes,
  };
}

function libraryStats(input: GamerInput, playedMinutes: number) {
  const librarySize = input.library.length;
  const backlogCount = input.library.filter((g) => g.minutes < BACKLOG_MINUTES).length;
  const top = input.library.reduce((a, b) => (b.minutes > a.minutes ? b : a));
  return {
    totalHours: playedMinutes / 60,
    librarySize,
    backlogCount,
    backlogRatio: backlogCount / librarySize,
    topGame: {
      name: input.facts.get(top.appid)?.name ?? null,
      hours: top.minutes / 60,
      share: top.minutes / playedMinutes,
    },
  };
}

function dealsOf(input: GamerInput): Features["wantDeals"] {
  const known = [...new Set(input.wantList)].flatMap((appid) => input.facts.get(appid) ?? []);
  const deals = known.filter((f) => f.isFree || f.discountPct > 0).length;
  return { known: known.length, share: known.length ? deals / known.length : 0 };
}

/** The value at which half the weight lies on each side; null with nothing to weigh. */
export function weightedMedian(items: { value: number; weight: number }[]): number | null {
  const total = sum(items.map((i) => i.weight));
  if (!total) return null;
  const sorted = [...items].sort((a, b) => a.value - b.value);
  let seen = 0;
  for (const item of sorted) {
    seen += item.weight;
    if (seen >= total / 2) return item.value;
  }
  return sorted.at(-1)!.value;
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
