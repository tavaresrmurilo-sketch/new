ALTER TABLE "users" ADD COLUMN "is_test" boolean DEFAULT false NOT NULL;--> statement-breakpoint
-- Contas que já existiam com e-mail de domínio reservado a testes (example.com, .test...) passam a ser de teste.
UPDATE "users" SET "is_test" = true WHERE lower(split_part("email", '@', 2)) ~ '^(example\.(com|org|net)|.+\.(test|example|invalid))$';
