ALTER TABLE "ai_messages" ADD COLUMN "used_google" boolean;--> statement-breakpoint
ALTER TABLE "google_accounts" ADD COLUMN "ai_allowed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "google_accounts" ADD COLUMN "ai_allowed_provider" text;