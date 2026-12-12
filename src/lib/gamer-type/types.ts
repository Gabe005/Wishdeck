/**
 * The shapes Gamer Type works on (ADRs 0007, 0034). Everything in src/lib/gamer-type except
 * the loader is pure: no database, no clock. The page, the import and the tests all run the
 * same code.
 */
import type { ArchetypeId, ModifierId } from "@/lib/gamer-type/archetypes";
import type { GroupId } from "@/lib/gamer-type/groups";

/** One catalog game, as Gamer Type sees it. */
export interface GameFacts {
  appid: number;
  name: string;
  /** Steam tag names, most-applied first. */
  tags: string[];
  releaseYear: number | null;
  /** Share of positive Steam reviews, 0-100. */
  reviewPct: number;
  reviewCount: number;
  isFree: boolean;
  discountPct: number;
}

/** Everything one person has told us. Appids may be outside the catalog. */
export interface GamerInput {
  /** Every owned game, played or not, with lifetime playtime. Empty for a guest. */
  library: { appid: number; minutes: number }[];
  /** The Steam wishlist plus Wishdeck right swipes: what they want next. */
  wantList: number[];
  /** Right and left swipes in Wishdeck. */
  wants: number[];
  passes: number[];
  /** Catalog facts for every appid above that the catalog has. */
  facts: Map<number, GameFacts>;
}

/**
 * The stats a type is picked from and its copy is written with. "Weight" is hours for a
 * library and right swipes for a guest, so shares read the same either way.
 */
export interface Features {
  /** "library": from playtime. "swipes": a guest's provisional type, from right swipes. */
  source: "library" | "swipes";
  /** Hours (library) or right swipes (guest) on games the catalog has tags for. */
  taggedWeight: number;
  /** Share of all played hours that had tags; always 1 for swipes. */
  coverage: number;
  /** Share of tagged weight in games with any of the group's tags in their top 7. */
  groups: Record<GroupId, number>;
  /** The three tags with the most weight, and their shares. */
  topTags: { name: string; share: number }[];

  // Library only: null for a guest.
  totalHours: number | null;
  librarySize: number | null;
  /** Owned games with under an hour played. */
  backlogCount: number | null;
  backlogRatio: number | null;
  /** The most-played game. `name` is null when the catalog doesn't have it. */
  topGame: { name: string | null; hours: number; share: number } | null;

  /** Weighted medians over the games we have facts for; null with none. */
  medianReleaseYear: number | null;
  medianReviewCount: number | null;
  /** Share of weight in games Steam rates Mixed or worse (under 70% positive). */
  mixedShare: number;
  /** How much of the want list is free or discounted, over the games we have facts for. */
  wantDeals: { known: number; share: number };
  swipes: { count: number; rightRate: number };
}

export interface Scored<Id> {
  id: Id;
  score: number;
}

/** A picked type, before copy. `ranked` holds every archetype but The Tourist. */
export interface GamerType {
  primary: ArchetypeId;
  modifier: ModifierId | null;
  provisional: boolean;
  ranked: Scored<ArchetypeId>[];
  features: Features;
}
