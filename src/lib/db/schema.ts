import { sql } from "drizzle-orm";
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

/** Small key/value store for the ingestion pipeline: resume cursor, last run times. */
export const ingestState = pgTable("ingest_state", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
