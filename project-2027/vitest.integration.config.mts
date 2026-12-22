import path from "node:path";
import { defineConfig } from "vitest/config";

/**
 * Testes de integração: rodam as ações do servidor de verdade (cadastro, onboarding, telas)
 * contra um Postgres local descartável. O banco precisa terminar em "_test" e é APAGADO e
 * recriado no início (tests/integration/global-setup.ts). Rode com: npm run test:integracao
 */
const databaseUrl = process.env.INTEGRATION_DATABASE_URL ?? "postgresql://p27:p27@localhost:5432/project2027_integration_test";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
      "server-only": path.resolve(import.meta.dirname, "tests/server-only-stub.ts"),
    },
  },
  test: {
    environment: "node",
    include: ["tests/integration/**/*.test.ts"],
    globalSetup: ["tests/integration/global-setup.ts"],
    setupFiles: ["tests/integration/setup.ts"],
    globals: false,
    fileParallelism: false,
    testTimeout: 60_000,
    hookTimeout: 180_000,
    env: {
      DATABASE_URL: databaseUrl,
      APP_SECRET: "integration-only-secret-0123456789abcdef",
      // Dados cifrados no banco, como em produção depois da ativação (chave só de testes).
      DATA_ENCRYPTION_KEY: "aW50ZWdyYWNhby1jaGF2ZS1kZS1kYWRvcy0wMDAwMDE=",
      DATA_ENCRYPTION_KEYS_OLD: "",
      DATA_ENCRYPTION: "ativa",
      SIGNUP_MODE: "aberto",
      SIGNUP_CODE: "",
      SIGNUP_HOURLY_LIMIT: "",
      AI_API_KEY: "",
      ANTHROPIC_API_KEY: "",
      OPENAI_API_KEY: "",
      AI_PROVIDER: "",
      CLOUDFLARE_API_TOKEN: "",
      CLOUDFLARE_ACCOUNT_ID: "",
      CLOUDFLARE_AI_MODEL: "",
      AI_DAILY_NEURONS: "",
      AI_DAILY_NEURONS_PER_USER: "",
      VAPID_PUBLIC_KEY: "",
      VAPID_PRIVATE_KEY: "",
      GOOGLE_CLIENT_ID: "",
      GOOGLE_CLIENT_SECRET: "",
      CRON_SECRET: "integration-cron-secret-0123456789",
    },
  },
});
