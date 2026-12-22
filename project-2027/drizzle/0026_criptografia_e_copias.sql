CREATE TABLE "data_keys" (
	"kid" text PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"backup_verified_at" timestamp with time zone,
	"retired_at" timestamp with time zone
);
