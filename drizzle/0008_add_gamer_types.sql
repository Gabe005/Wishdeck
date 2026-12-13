CREATE TABLE "gamer_types" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"primary" text NOT NULL,
	"modifier" text,
	"provisional" boolean NOT NULL,
	"features" jsonb NOT NULL,
	"ranked" jsonb NOT NULL,
	"computed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"share_code" text,
	"shared_at" timestamp with time zone,
	CONSTRAINT "gamer_types_share_code_unique" UNIQUE("share_code")
);
--> statement-breakpoint
ALTER TABLE "gamer_types" ADD CONSTRAINT "gamer_types_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;