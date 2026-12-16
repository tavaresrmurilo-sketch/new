ALTER TABLE "exercises" ADD COLUMN "based_on_id" uuid;--> statement-breakpoint
ALTER TABLE "workout_plan_exercises" ADD COLUMN "set_scheme" jsonb;--> statement-breakpoint
ALTER TABLE "workout_plans" ADD COLUMN "reminder_time" text;--> statement-breakpoint
ALTER TABLE "workout_sets" ADD COLUMN "target_load_kg" real;--> statement-breakpoint
ALTER TABLE "exercises" ADD CONSTRAINT "exercises_based_on_id_exercises_id_fk" FOREIGN KEY ("based_on_id") REFERENCES "public"."exercises"("id") ON DELETE set null ON UPDATE no action;