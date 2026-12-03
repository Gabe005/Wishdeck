ALTER TABLE "games" ADD COLUMN "developers" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "publishers" text[] DEFAULT '{}'::text[] NOT NULL;