CREATE TABLE "food_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"date" date NOT NULL,
	"slot" text NOT NULL,
	"source" text NOT NULL,
	"food_ref" text,
	"name" text NOT NULL,
	"brand" text,
	"quantity_g" real,
	"portion_label" text,
	"kcal" real,
	"protein_g" real,
	"carbs_g" real,
	"fat_g" real,
	"fiber_g" real,
	"sodium_mg" real,
	"estimated" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "food_products" (
	"barcode" text PRIMARY KEY NOT NULL,
	"found" boolean NOT NULL,
	"name" text,
	"brand" text,
	"quantity" text,
	"serving_g" real,
	"per100" jsonb,
	"image_url" text,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "water_containers" jsonb DEFAULT '[{"label":"Copo","ml":200},{"label":"Caneca","ml":300},{"label":"Garrafa","ml":500}]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "food_entries" ADD CONSTRAINT "food_entries_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "food_entries_user_date_idx" ON "food_entries" USING btree ("user_id","date");