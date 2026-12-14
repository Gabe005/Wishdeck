import { sql } from "drizzle-orm";
import type { ImportReport } from "@/lib/account/privacy";
import type { Media } from "@/lib/details/media";
import type { Requirements } from "@/lib/details/requirements";
import type { Features, Scored } from "@/lib/gamer-type/types";
import {
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

/**
 * The database schema, as TypeScript. `pnpm db:generate` turns changes here into SQL
 * migration files in drizzle/, and `pnpm db:migrate` applies them to Neon.
 * See docs/architecture.md#data-model for the diagram.
 */

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  // Changes only when the row's data actually changes (see src/lib/catalog/upsert.ts).
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
};

/** One row per game in the catalog: everything a card shows. */
export const games = pgTable(
  "games",
  {
    appid: integer("appid").primaryKey(),
    name: text("name").notNull(),
    shortDescription: text("short_description").notNull(),
    headerImage: text("header_image").notNull(),
    // Portrait 600x900 art for the binder; not every game has one.
    capsuleImage: text("capsule_image"),
    isFree: boolean("is_free").notNull(),
    // US prices in cents. Null when the game is free.
    priceCents: integer("price_cents"),
    originalPriceCents: integer("original_price_cents"),
    discountPct: smallint("discount_pct").notNull().default(0),
    reviewCount: integer("review_count").notNull(),
    reviewPct: smallint("review_pct").notNull(),
    // Steam's 1-9 scale; 9 = Overwhelmingly Positive. Drives the card's rarity tier.
    reviewScore: smallint("review_score").notNull(),
    reviewLabel: text("review_label").notNull(),
    releasedAt: timestamp("released_at", { withTimezone: true }),
    contentDescriptorIds: integer("content_descriptor_ids")
      .array()
      .notNull()
      .default(sql`'{}'::integer[]`),
    // Shown on the card's back (ADRs 0016, 0020). Arrays: some games have several.
    developers: text("developers")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    publishers: text("publishers")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    // 1 = most reviewed listed game. The card's serial number. Computed after each run.
    popularityRank: integer("popularity_rank"),
    // Set when a game stops qualifying (removed from the store, hidden...). Kept, not
    // deleted, so swipes that point at it (from M2) stay valid.
    delistedAt: timestamp("delisted_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [index("games_popularity_rank_idx").on(t.popularityRank)],
);

/** Steam user tags ("Roguelike", "Cozy", ...), with how distinctive each one is. */
export const tags = pgTable("tags", {
  id: integer("id").primaryKey(),
  // Null if a game uses a tag that Steam's tag list doesn't name (rare).
  name: text("name"),
  // How many listed games carry this tag, and the resulting IDF (see ADR 0006).
  gameCount: integer("game_count").notNull().default(0),
  idf: doublePrecision("idf"),
});

/** Which tags each game has, how strongly, and its recommender score. */
export const gameTags = pgTable(
  "game_tags",
  {
    appid: integer("appid")
      .notNull()
      .references(() => games.appid, { onDelete: "cascade" }),
    tagId: integer("tag_id")
      .notNull()
      .references(() => tags.id),
    // Steam's raw weight for this tag on this game (higher = more players applied it).
    weight: integer("weight").notNull(),
    // weight / max weight on this game x tag IDF, scaled so each game's vector has length 1.
    score: doublePrecision("score"),
  },
  (t) => [primaryKey({ columns: [t.appid, t.tagId] }), index("game_tags_tag_id_idx").on(t.tagId)],
);

/**
 * Cache for the card's back (ADRs 0016, 0020): fetched from Steam the first time
 * someone opens a game's details, then refreshed when stale. Each part has its own clock.
 */
export const gameDetails = pgTable("game_details", {
  appid: integer("appid")
    .primaryKey()
    .references(() => games.appid, { onDelete: "cascade" }),
  // Parsed system requirements: { level, items: [{ label, value }] }, or null if none.
  requirements: jsonb("requirements").$type<Requirements | null>(),
  // Screenshots and trailers (ADR 0017). Null = not fetched yet.
  media: jsonb("media").$type<Media | null>(),
  // When the store details (requirements AND media, one Steam call) were last fetched.
  requirementsFetchedAt: timestamp("requirements_fetched_at", { withTimezone: true }),
  latestPatchAt: timestamp("latest_patch_at", { withTimezone: true }),
  latestPatchTitle: text("latest_patch_title"),
  latestPatchUrl: text("latest_patch_url"),
  patchFetchedAt: timestamp("patch_fetched_at", { withTimezone: true }),
});

/** Small key/value store for the ingestion pipeline: resume cursor, last run times. */
export const ingestState = pgTable("ingest_state", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// ── People (Milestone 2: guests; Milestone 3: Steam sign-in and import) ──────────────

/** A person using Wishdeck. Guests have no steam_id; signing in through Steam (M3) adds it. */
export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  // The public SteamID64 (17 digits), proven by a verified OpenID login (ADR 0026).
  steamId: text("steam_id").unique(),
  // From GetPlayerSummaries at each import. The only profile fields we keep.
  personaName: text("persona_name"),
  avatarUrl: text("avatar_url"),
  // When the last Steam import finished, and what it could read (ADRs 0027, 0028).
  steamImportedAt: timestamp("steam_imported_at", { withTimezone: true }),
  steamImport: jsonb("steam_import").$type<ImportReport>(),
  // Collector XP (ADR 0020). Levels and titles are derived from it, never stored.
  xp: integer("xp").notNull().default(0),
  // When they finished (or skipped) the first-visit starter picks (ADR 0023).
  onboardedAt: timestamp("onboarded_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Logged-in browsers. The cookie holds a random token; only its SHA-256 hash is stored
 * here, so a leaked copy of this table can't be used to impersonate anyone.
 */
export const sessions = pgTable(
  "sessions",
  {
    tokenHash: text("token_hash").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (t) => [index("sessions_user_id_idx").on(t.userId)],
);

/** Every swipe: one row per person per game (undo deletes it). */
export const swipes = pgTable(
  "swipes",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    appid: integer("appid")
      .notNull()
      .references(() => games.appid, { onDelete: "cascade" }),
    // "want" (right) or "pass" (left).
    direction: text("direction", { enum: ["want", "pass"] }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.appid] })],
);

/**
 * The "3 games you love" picked on a first visit (ADR 0023). Their tags seed the deck
 * until the recommender (M4), which keeps using them as a taste signal.
 */
export const starterPicks = pgTable(
  "starter_picks",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    appid: integer("appid")
      .notNull()
      .references(() => games.appid, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.appid] })],
);

/** The Wishdeck want list (ADR 0003): right swipes, plus the Steam handoff state. */
export const wishlistItems = pgTable(
  "wishlist_items",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    appid: integer("appid")
      .notNull()
      .references(() => games.appid, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    // When they clicked "Wishlist on Steam" for it, and when an import (M3) confirmed it.
    sentToSteamAt: timestamp("sent_to_steam_at", { withTimezone: true }),
    confirmedOnSteamAt: timestamp("confirmed_on_steam_at", { withTimezone: true }),
  },
  (t) => [primaryKey({ columns: [t.userId, t.appid] })],
);

/**
 * The Steam library, as of the last import (M3). Steam is the source of truth: each import
 * replaces these rows, and a library that turns private is forgotten. No foreign key to
 * games: most libraries hold games our catalog skips, and Gamer Type (M5) counts them too.
 */
export const ownedGames = pgTable(
  "owned_games",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    appid: integer("appid").notNull(),
    playtimeMinutes: integer("playtime_minutes").notNull(),
    // Only for games played in the last two weeks.
    playtimeRecentMinutes: integer("playtime_recent_minutes"),
    // Steam leaves this out when reading someone else's library (docs/steam-api.md).
    lastPlayedAt: timestamp("last_played_at", { withTimezone: true }),
  },
  (t) => [primaryKey({ columns: [t.userId, t.appid] })],
);

/**
 * The Steam wishlist, as of the last import (M3). Imported, never written by us: the
 * Wishdeck want list is wishlist_items. Comparing the two gives the binder's "On Steam".
 */
export const steamWishlist = pgTable(
  "steam_wishlist",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    appid: integer("appid").notNull(),
    priority: integer("priority"),
    addedAt: timestamp("added_at", { withTimezone: true }),
  },
  (t) => [primaryKey({ columns: [t.userId, t.appid] })],
);

/** Achievements a person has unlocked (ADR 0020). Definitions live in code. */
export const userAchievements = pgTable(
  "user_achievements",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    achievementId: text("achievement_id").notNull(),
    unlockedAt: timestamp("unlocked_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.achievementId] })],
);

// ── Gamer Type (Milestone 5; ADRs 0007, 0034) ───────────────────────────────────────────

/**
 * Each person's Gamer Type, worked out at import (and on the player card page for guests)
 * and stored with the stats it came from. The words are not stored: they are rebuilt from
 * `features` by src/lib/gamer-type/copy.ts, so fixing a typo fixes every card.
 */
export const gamerTypes = pgTable("gamer_types", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  // An ArchetypeId and ModifierId from src/lib/gamer-type/archetypes.ts.
  primary: text("primary").notNull(),
  modifier: text("modifier"),
  // From swipes rather than playtime: a guest's type, never shareable (ADR 0034).
  provisional: boolean("provisional").notNull(),
  features: jsonb("features").$type<Features>().notNull(),
  ranked: jsonb("ranked").$type<Scored<string>[]>().notNull(),
  computedAt: timestamp("computed_at", { withTimezone: true }).notNull().defaultNow(),
  // The /t/<code> share link: random, made only when Share is pressed, null when not shared.
  shareCode: text("share_code").unique(),
  sharedAt: timestamp("shared_at", { withTimezone: true }),
});

// ── Rate limits (ADR 0038) ────────────────────────────────────────────────────────────

/**
 * One counter per rate-limit key (src/lib/rate-limit/store.ts). The key is a SHA-256 hash
 * of the limit's name and who is counted (a user ID or an address), so no address is
 * stored. Rows restart when their window passes; old ones are pruned now and then.
 */
export const rateLimits = pgTable("rate_limits", {
  key: text("key").primaryKey(),
  windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
  hits: integer("hits").notNull(),
});
