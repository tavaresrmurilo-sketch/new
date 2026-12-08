import { defineConfig, devices } from "@playwright/test";
import { E2E } from "./tests/e2e/env";

/**
 * Testes ponta a ponta contra a versão de produção (`next build` + `next start`).
 * Usam um banco separado (E2E_DATABASE_URL, padrão: project2027_test no Postgres local),
 * que é APAGADO e recriado a cada execução. Rode com: npm run test:e2e
 */
export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  forbidOnly: Boolean(process.env.CI),
  reporter: [["list"]],
  outputDir: "test-results",
  use: {
    baseURL: E2E.baseURL,
    locale: "pt-BR",
    timezoneId: E2E.timezone,
    trace: "off",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "setup", testMatch: /auth\.setup\.ts/, use: { ...devices["Pixel 7"] } },
    {
      name: "android",
      dependencies: ["setup"],
      testIgnore: /auth\.setup\.ts/,
      use: { ...devices["Pixel 7"], storageState: E2E.storageState },
    },
  ],
  webServer: {
    // Recria o banco de testes e só então sobe o servidor (que já encontra as tabelas prontas).
    command: `npx tsx tests/e2e/reset-db.ts && npx next start -p ${E2E.port}`,
    url: `${E2E.baseURL}/api/health`,
    reuseExistingServer: false,
    timeout: 180_000,
    stdout: "pipe",
    stderr: "pipe",
    env: {
      DATABASE_URL: E2E.databaseUrl,
      APP_SECRET: "e2e-only-secret-e2e-only-secret-0123456789",
      SIGNUP_CODE: E2E.signupCode,
      CRON_SECRET: E2E.cronSecret,
      // Sem chaves externas: o assistente roda no modo básico e as integrações ficam desligadas.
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
