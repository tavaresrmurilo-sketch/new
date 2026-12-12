CREATE TABLE "snoozed_reminders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"url" text NOT NULL,
	"tag" text,
	"send_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "snoozed_reminders" ADD CONSTRAINT "snoozed_reminders_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "snoozed_reminders_send_at_idx" ON "snoozed_reminders" USING btree ("send_at");--> statement-breakpoint
CREATE INDEX "snoozed_reminders_user_idx" ON "snoozed_reminders" USING btree ("user_id");