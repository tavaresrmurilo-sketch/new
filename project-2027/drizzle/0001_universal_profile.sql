ALTER TABLE "goals" ALTER COLUMN "category" SET DEFAULT 'saude';--> statement-breakpoint
ALTER TABLE "personal_records" ALTER COLUMN "category" SET DEFAULT 'forca';--> statement-breakpoint
ALTER TABLE "personal_records" ALTER COLUMN "unit" SET DEFAULT 'kg';--> statement-breakpoint
ALTER TABLE "profiles" ALTER COLUMN "return_label" SET DEFAULT 'Meu marco';--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "goals" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "experience_level" text DEFAULT 'iniciante' NOT NULL;--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "training_place" text DEFAULT 'academia' NOT NULL;--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "activities" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "limitations" text;--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "ai_consent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "birth_date" date;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "terms_accepted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "health_consent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "guardian_consent_at" timestamp with time zone;