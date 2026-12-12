ALTER TABLE "hydration_logs" ADD COLUMN "client_id" text;--> statement-breakpoint
CREATE UNIQUE INDEX "hydration_user_client_idx" ON "hydration_logs" USING btree ("user_id","client_id");