ALTER TABLE "email_log" ADD COLUMN "error_code" text;--> statement-breakpoint
ALTER TABLE "email_log" ADD COLUMN "attempts" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "email_log" ADD COLUMN "provider_message_id" text;--> statement-breakpoint
ALTER TABLE "email_log" ADD COLUMN "delivery" text;--> statement-breakpoint
ALTER TABLE "email_log" ADD COLUMN "delivery_detail" text;--> statement-breakpoint
ALTER TABLE "email_log" ADD COLUMN "delivery_checked_at" timestamp with time zone;