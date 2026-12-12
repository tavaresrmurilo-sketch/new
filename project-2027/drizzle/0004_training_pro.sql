ALTER TABLE "profiles" ADD COLUMN "equipment" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "workout_sessions" ADD COLUMN "duration_sec" integer;--> statement-breakpoint
ALTER TABLE "workout_sessions" ADD COLUMN "records" jsonb DEFAULT '[]'::jsonb NOT NULL;