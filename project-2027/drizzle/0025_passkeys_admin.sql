CREATE TABLE "admin_passkeys" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"credential_id" text NOT NULL,
	"public_key" text NOT NULL,
	"counter" bigint DEFAULT 0 NOT NULL,
	"transports" text[] DEFAULT '{}'::text[] NOT NULL,
	"rp_id" text NOT NULL,
	"aaguid" text,
	"synced" boolean DEFAULT false NOT NULL,
	"label" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_used_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "admin_passkeys_credential_id_unique" UNIQUE("credential_id")
);
--> statement-breakpoint
CREATE TABLE "webauthn_challenges" (
	"session_id" uuid NOT NULL,
	"purpose" text NOT NULL,
	"user_id" uuid NOT NULL,
	"challenge_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "webauthn_challenges_session_id_purpose_pk" PRIMARY KEY("session_id","purpose")
);
--> statement-breakpoint
ALTER TABLE "mfa_factors" ADD COLUMN "revoked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "mfa_factors" ADD COLUMN "revoked_reason" text;--> statement-breakpoint
ALTER TABLE "mfa_factors" ADD COLUMN "pending_secret_enc" text;--> statement-breakpoint
ALTER TABLE "mfa_factors" ADD COLUMN "pending_created_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "mfa_recovery_codes" ADD COLUMN "expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "admin_passkeys" ADD CONSTRAINT "admin_passkeys_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "webauthn_challenges" ADD CONSTRAINT "webauthn_challenges_session_id_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "webauthn_challenges" ADD CONSTRAINT "webauthn_challenges_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "admin_passkeys_user_idx" ON "admin_passkeys" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "webauthn_challenges_expires_idx" ON "webauthn_challenges" USING btree ("expires_at");--> statement-breakpoint
-- Renovação obrigatória das chaves do aplicativo autenticador criadas antes desta versão: elas ficam
-- guardadas (nada é apagado), mas deixam de liberar o painel. Códigos de recuperação continuam valendo.
-- O last_step no máximo faz a versão anterior do app também recusar essas chaves (durante a publicação e
-- numa eventual reversão); a chave nova grava o valor normal ao ser confirmada.
UPDATE "mfa_factors" SET "revoked_at" = now(), "revoked_reason" = 'renovacao_obrigatoria', "last_step" = 9007199254740991 WHERE "revoked_at" IS NULL;--> statement-breakpoint
-- Configuração começada e nunca confirmada: a chave mostrada na tela não pode mais ser confirmada.
UPDATE "mfa_factors" SET "secret_enc" = 'invalidada' WHERE "confirmed_at" IS NULL;--> statement-breakpoint
-- As sessões verificadas com a chave antiga precisam se verificar de novo (ninguém é desconectado do app).
UPDATE "sessions" SET "mfa_verified_at" = NULL WHERE "mfa_verified_at" IS NOT NULL;--> statement-breakpoint
INSERT INTO "admin_audit_log" ("admin_id", "admin_email", "action", "target_user_id", "details")
SELECT f."user_id", u."email", 'invalidou_chave_do_autenticador', f."user_id", '{"motivo": "renovacao obrigatoria"}'::jsonb
FROM "mfa_factors" f JOIN "users" u ON u."id" = f."user_id";
