import {
  ARCHETYPES,
  MIN_MODIFIER,
  MIN_PRIMARY,
  MODIFIERS,
  type ArchetypeId,
  type ModifierId,
} from "@/lib/gamer-type/archetypes";
import { extractFeatures } from "@/lib/gamer-type/features";
import type { Features, GamerInput, GamerType, Scored } from "@/lib/gamer-type/types";

/** Every rule in a table, scored and sorted: highest score first, then priority, then id. */
function rankRules<Id extends string>(
  rules: Record<Id, { priority: number; score: (f: Features) => number }>,
  f: Features,
): (Scored<Id> & { priority: number })[] {
  return (Object.keys(rules) as Id[])
    .map((id) => ({ id, score: rules[id].score(f), priority: rules[id].priority }))
    .sort((a, b) => b.score - a.score || b.priority - a.priority || a.id.localeCompare(b.id));
}

/** Pick a type from stats. Pure: the same features always give the same type. */
export function pickType(features: Features): GamerType {
  const ranked = rankRules(ARCHETYPES, features);
  const best = ranked[0];
  const primary: ArchetypeId = best && best.score >= MIN_PRIMARY ? best.id : "tourist";

  const topModifier = rankRules(MODIFIERS, features)[0];
  const modifier: ModifierId | null =
    topModifier && topModifier.score >= MIN_MODIFIER ? topModifier.id : null;

  return {
    primary,
    modifier,
    provisional: features.source === "swipes",
    ranked: ranked.map(({ id, score }) => ({ id, score })),
    features,
  };
}

/** From raw input to a type; null when there isn't enough to go on yet. */
export function gamerTypeOf(input: GamerInput): GamerType | null {
  const features = extractFeatures(input);
  return features ? pickType(features) : null;
}
