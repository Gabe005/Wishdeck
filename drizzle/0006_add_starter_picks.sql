CREATE TABLE "starter_picks" (
	"user_id" uuid NOT NULL,
	"appid" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "starter_picks_user_id_appid_pk" PRIMARY KEY("user_id","appid")
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "onboarded_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "starter_picks" ADD CONSTRAINT "starter_picks_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "starter_picks" ADD CONSTRAINT "starter_picks_appid_games_appid_fk" FOREIGN KEY ("appid") REFERENCES "public"."games"("appid") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- Anyone who already swiped is past onboarding (ADR 0023).
UPDATE "users" SET "onboarded_at" = "created_at" WHERE EXISTS (SELECT 1 FROM "swipes" s WHERE s."user_id" = "users"."id");
