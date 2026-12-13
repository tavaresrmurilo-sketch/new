ALTER TABLE "notification_log" ADD COLUMN "status" text DEFAULT 'enviado' NOT NULL;--> statement-breakpoint
ALTER TABLE "snoozed_reminders" ADD COLUMN "reminder_key" text;