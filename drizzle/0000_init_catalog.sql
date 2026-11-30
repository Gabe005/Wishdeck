CREATE TABLE "game_tags" (
	"appid" integer NOT NULL,
	"tag_id" integer NOT NULL,
	"weight" integer NOT NULL,
	"score" double precision,
	CONSTRAINT "game_tags_appid_tag_id_pk" PRIMARY KEY("appid","tag_id")
);
--> statement-breakpoint
CREATE TABLE "games" (
	"appid" integer PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"short_description" text NOT NULL,
	"header_image" text NOT NULL,
	"capsule_image" text,
	"is_free" boolean NOT NULL,
	"price_cents" integer,
	"original_price_cents" integer,
	"discount_pct" smallint DEFAULT 0 NOT NULL,
	"review_count" integer NOT NULL,
	"review_pct" smallint NOT NULL,
	"review_score" smallint NOT NULL,
	"review_label" text NOT NULL,
	"released_at" timestamp with time zone,
	"content_descriptor_ids" integer[] DEFAULT '{}'::integer[] NOT NULL,
	"popularity_rank" integer,
	"delisted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ingest_state" (
	"key" text PRIMARY KEY NOT NULL,
	"value" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tags" (
	"id" integer PRIMARY KEY NOT NULL,
	"name" text,
	"game_count" integer DEFAULT 0 NOT NULL,
	"idf" double precision
);
--> statement-breakpoint
ALTER TABLE "game_tags" ADD CONSTRAINT "game_tags_appid_games_appid_fk" FOREIGN KEY ("appid") REFERENCES "public"."games"("appid") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game_tags" ADD CONSTRAINT "game_tags_tag_id_tags_id_fk" FOREIGN KEY ("tag_id") REFERENCES "public"."tags"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "game_tags_tag_id_idx" ON "game_tags" USING btree ("tag_id");--> statement-breakpoint
CREATE INDEX "games_popularity_rank_idx" ON "games" USING btree ("popularity_rank");