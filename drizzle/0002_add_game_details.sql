CREATE TABLE "game_details" (
	"appid" integer PRIMARY KEY NOT NULL,
	"requirements" jsonb,
	"requirements_fetched_at" timestamp with time zone,
	"latest_patch_at" timestamp with time zone,
	"latest_patch_title" text,
	"latest_patch_url" text,
	"patch_fetched_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "game_details" ADD CONSTRAINT "game_details_appid_games_appid_fk" FOREIGN KEY ("appid") REFERENCES "public"."games"("appid") ON DELETE cascade ON UPDATE no action;