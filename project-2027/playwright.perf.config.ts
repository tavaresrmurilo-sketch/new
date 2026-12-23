import { defineConfig, devices } from "@playwright/test";
import { E2E } from "./tests/e2e/env";

/**
 * Medição de desempenho (npm run perf): abre as telas principais com rede móvel lenta e CPU
 * limitada, como um celular comum, e grava os números em PERF_OUT (JSON). Usa a mesma conta de
 * teste dos testes ponta a ponta: criada no início e excluída no final.
 */
const personSession = { storageState: E2E.storageState };
const proxyServer = process.env.HTTPS_PROXY || process.env.https_proxy;
const iphone = { ...devices["iPhone 13 Pro Max"], browserName: "chromium" as const };

export default defineConfig({
  testDir: "tests",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 1_800_000,
  expect: { timeout: 30_000 },
  reporter: [["list"]],
  outputDir: "test-results/perf",
  use: {
    baseURL: E2E.baseURL,
    locale: "pt-BR",
    timezoneId: E2E.timezone,
    trace: "off",
    ...(E2E.remote && proxyServer ? { proxy: { server: proxyServer } } : {}),
  },
  projects: [
    { name: "setup", testMatch: /e2e\/auth\.setup\.ts/, teardown: "cleanup", use: { ...devices["Pixel 7"] } },
    { name: "perf-iphone", dependencies: ["setup"], testMatch: /perf\/medir\.spec\.ts/, use: { ...iphone, ...personSession } },
    { name: "perf-android", dependencies: ["setup"], testMatch: /perf\/medir\.spec\.ts/, use: { ...devices["Pixel 7"], ...personSession } },
    { name: "cleanup", testMatch: /e2e\/conta\.teardown\.ts/, use: { ...devices["Pixel 7"], ...personSession } },
  ],
  webServer: E2E.remote
    ? undefined
    : {
        command: `npx tsx tests/e2e/reset-db.ts && npx next start -p ${E2E.port}`,
        url: `${E2E.baseURL}/api/health`,
        reuseExistingServer: false,
        timeout: 180_000,
        env: {
          DATABASE_URL: E2E.databaseUrl,
          APP_SECRET: "e2e-only-secret-e2e-only-secret-0123456789",
          // Como em produção depois da conversão: conversas e diário cifrados.
          DATA_ENCRYPTION_KEY: "ZTJlLWNoYXZlLWRlLWRhZG9zLXNvLXRlc3RlLTAwMDE=",
          DATA_ENCRYPTION_KEYS_OLD: "",
          DATA_ENCRYPTION: "ativa",
          SIGNUP_MODE: "aberto",
          SIGNUP_CODE: "",
          EMAIL_PROVIDER: "brevo",
          BREVO_API_KEY: "e2e-chave-falsa",
          EMAIL_FROM: "PROJECT 2027 <no-reply@example.com>",
          E2E_OUTBOX_SECRET: E2E.outboxSecret,
          ADMIN_SETUP_TOKEN: E2E.adminToken,
          CRON_SECRET: E2E.cronSecret,
          AI_API_KEY: "",
          ANTHROPIC_API_KEY: "",
          OPENAI_API_KEY: "",
          VAPID_PUBLIC_KEY: "",
          VAPID_PRIVATE_KEY: "",
          GOOGLE_CLIENT_ID: "",
          GOOGLE_CLIENT_SECRET: "",
          APP_URL: E2E.baseURL,
        },
      },
});
