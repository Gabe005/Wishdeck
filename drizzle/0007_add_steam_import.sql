CREATE TABLE "owned_games" (
	"user_id" uuid NOT NULL,
	"appid" integer NOT NULL,
	"playtime_minutes" integer NOT NULL,
	"playtime_recent_minutes" integer,
	"last_played_at" timestamp with time zone,
	CONSTRAINT "owned_games_user_id_appid_pk" PRIMARY KEY("user_id","appid")
);
--> statement-breakpoint
CREATE TABLE "steam_wishlist" (
	"user_id" uuid NOT NULL,
	"appid" integer NOT NULL,
	"priority" integer,
	"added_at" timestamp with time zone,
	CONSTRAINT "steam_wishlist_user_id_appid_pk" PRIMARY KEY("user_id","appid")
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "persona_name" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "avatar_url" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "steam_imported_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "steam_import" jsonb;--> statement-breakpoint
ALTER TABLE "owned_games" ADD CONSTRAINT "owned_games_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "steam_wishlist" ADD CONSTRAINT "steam_wishlist_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;