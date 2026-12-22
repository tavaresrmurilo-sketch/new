ALTER TABLE "profiles" ADD COLUMN "body_sealed" jsonb;--> statement-breakpoint
ALTER TABLE "sleep_logs" ADD COLUMN "details_sealed" jsonb;--> statement-breakpoint
ALTER TABLE "wellness_checkins" ADD COLUMN "answers_sealed" jsonb;