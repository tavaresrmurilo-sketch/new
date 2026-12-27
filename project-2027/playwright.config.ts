import { defineConfig, devices } from "@playwright/test";
import { E2E } from "./tests/e2e/env";

/**
 * Testes ponta a ponta.
 *
 * Local (npm run test:e2e): roda contra a versão de produção (`next build` + `next start`) com um
 * banco separado (E2E_DATABASE_URL, padrão: project2027_test no Postgres local), que é APAGADO e
 * recriado a cada execução.
 *
 * Remoto (npm run test:e2e:remoto, com E2E_BASE_URL): roda contra o app publicado, sem tocar em
 * outros dados — cria uma conta de teste, usa e a exclui no final. Veja tests/e2e/env.ts.
 */
const personSession = { storageState: E2E.storageState };
// Atrás de um proxy HTTPS (variável HTTPS_PROXY), as requisições que os testes fazem fora do
// navegador (`request`, `page.request`) também precisam passar por ele no modo remoto.
const proxyServer = process.env.HTTPS_PROXY || process.env.https_proxy;
// O tamanho da tela inteira (428 × 926) só chega ao navegador por aqui; sem ele, valeria o da área do Safari (428 × 746).
const iphone = { ...devices["iPhone 13 Pro Max"], browserName: "chromium" as const, contextOptions: { screen: { width: 428, height: 926 } } };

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
    ...(E2E.remote && proxyServer ? { proxy: { server: proxyServer } } : {}),
  },
  projects: [
    // Cria a conta de teste; no fim de tudo, "cleanup" a exclui (e confere que sumiu).
    { name: "setup", testMatch: /auth\.setup\.ts/, teardown: "cleanup", use: { ...devices["Pixel 7"] } },
    {
      name: "android",
      dependencies: ["setup"],
      testIgnore: [/auth\.setup\.ts/, /conta\.teardown\.ts/, /iphone\.spec\.ts/],
      use: { ...devices["Pixel 7"], ...personSession },
    },
    {
      // Safari do iPhone emulado no Chromium (tela, user agent e toque do iPhone 13 Pro Max).
      name: "iphone",
      dependencies: ["setup"],
      testMatch: /(iphone|abertura|auditoria|landing|planos)\.spec\.ts/,
      use: { ...iphone, ...personSession },
    },
    {
      // Computador: telas do app e página inicial num navegador de mesa (Chrome, 1440×900).
      name: "desktop",
      dependencies: ["setup"],
      testMatch: /(auditoria|landing|planos)\.spec\.ts/,
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 }, ...personSession },
    },
    { name: "cleanup", testMatch: /conta\.teardown\.ts/, use: { ...devices["Pixel 7"], ...personSession } },
  ],
  webServer: E2E.remote
    ? undefined
    : {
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
          // Dados cifrados no banco, como em produção depois da ativação (chave só de testes).
          DATA_ENCRYPTION_KEY: "ZTJlLWNoYXZlLWRlLWRhZG9zLXNvLXRlc3RlLTAwMDE=",
          DATA_ENCRYPTION_KEYS_OLD: "",
          // E2E_DATA_ENCRYPTION vazia testa com a criptografia desligada (o estado logo depois da primeira publicação).
          DATA_ENCRYPTION: process.env.E2E_DATA_ENCRYPTION ?? "ativa",
          // Cadastro aberto ao público (sem código de convite), como em produção.
          SIGNUP_MODE: "aberto",
          SIGNUP_CODE: "",
          // Envio de e-mails ligado: e-mails para example.com ficam na caixa de saída de testes.
          EMAIL_PROVIDER: "brevo",
          BREVO_API_KEY: "e2e-chave-falsa",
          EMAIL_FROM: "PROJECT 2027 <no-reply@example.com>",
          E2E_OUTBOX_SECRET: E2E.outboxSecret,
          ADMIN_SETUP_TOKEN: E2E.adminToken,
          CRON_SECRET: E2E.cronSecret,
          // Sem chaves externas: o assistente roda no modo básico e as integrações ficam desligadas.
          AI_API_KEY: "",
          ANTHROPIC_API_KEY: "",
          OPENAI_API_KEY: "",
          // Cloudflare "configurada" com valores falsos: a IA externa fica desligada para o público
          // (padrão), como em produção, e nada é enviado para fora.
          AI_PROVIDER: "",
          CLOUDFLARE_API_TOKEN: "e2e-token-falso",
          CLOUDFLARE_ACCOUNT_ID: "0123456789abcdef0123456789abcdef",
          CLOUDFLARE_AI_MODEL: "",
          VAPID_PUBLIC_KEY: "",
          VAPID_PRIVATE_KEY: "",
          GOOGLE_CLIENT_ID: "",
          GOOGLE_CLIENT_SECRET: "",
          APP_URL: E2E.baseURL,
        },
      },
});
