import path from "node:path";

/**
 * Configuração compartilhada pelos testes ponta a ponta.
 *
 * Modo local (padrão): sobe `next start` com um banco de testes descartável e chaves falsas.
 * Modo remoto: com E2E_BASE_URL (ex.: a URL de produção), os testes rodam contra o app publicado
 * usando uma conta de teste própria, que é EXCLUÍDA no final (conta.teardown.ts). Nesse modo,
 * E2E_CRON_SECRET precisa ter o valor real do servidor (e E2E_SIGNUP_CODE, só se o cadastro
 * estiver em modo convite); as variáveis E2E_EXPECT_* dizem quais integrações devem estar
 * configuradas lá — o teste confere o estado real.
 */
const port = Number(process.env.E2E_PORT ?? 3300);
const remoteUrl = process.env.E2E_BASE_URL?.trim().replace(/\/+$/, "") || undefined;
const flag = (name: string) => process.env[name] === "1" || process.env[name] === "true";
// No modo remoto, cada execução usa um e-mail novo. Definido aqui (no processo principal),
// vale também para os processos dos testes, que herdam as variáveis de ambiente.
if (remoteUrl && !process.env.E2E_EMAIL) process.env.E2E_EMAIL = `e2e.${Date.now().toString(36)}@example.com`;

export const E2E = {
  port,
  remote: Boolean(remoteUrl),
  baseURL: remoteUrl ?? `http://localhost:${port}`,
  databaseUrl: process.env.E2E_DATABASE_URL ?? "postgresql://p27:p27@localhost:5432/project2027_test",
  timezone: "America/Sao_Paulo",
  /** Só para servidores em modo convite (SIGNUP_MODE=convite); o padrão é cadastro aberto. */
  signupCode: process.env.E2E_SIGNUP_CODE ?? "",
  cronSecret: process.env.E2E_CRON_SECRET ?? "e2e-cron-secret-0123456789abcdef",
  /** Segredo da caixa de saída de testes (e-mails para example.com). No modo remoto, o do servidor. */
  outboxSecret: process.env.E2E_OUTBOX_SECRET ?? (remoteUrl ? "" : "e2e-caixa-de-saida-0123456789abcdef"),
  /** Token do servidor para administradores: local ou prévia isolada (E2E_ADMIN_TOKEN). Nunca o da produção. */
  adminToken: remoteUrl ? (process.env.E2E_ADMIN_TOKEN ?? "") : "e2e-token-de-ativacao-admin-0123456789",
  /** Integrações que o servidor testado deve ter configuradas (no modo local, nenhuma). */
  expect: {
    push: flag("E2E_EXPECT_PUSH"),
    google: flag("E2E_EXPECT_GOOGLE"),
    ai: flag("E2E_EXPECT_AI"),
  },
  // Sessão da conta de teste salva pelo auth.setup.ts (fora do git). Arquivos separados para o
  // servidor local e o remoto: uma execução local não sobrescreve a sessão de uma execução remota.
  storageState: path.resolve(process.cwd(), `tests/e2e/.auth/pessoa-${remoteUrl ? "remoto" : "local"}${port === 3300 ? "" : `-${port}`}.json`),
  person: {
    name: "Alex Teste",
    email: process.env.E2E_EMAIL ?? "pessoa.e2e@example.com",
    password: process.env.E2E_PASSWORD ?? "saude-2027-ok",
  },
};

if (E2E.remote && !process.env.E2E_CRON_SECRET) {
  throw new Error("Modo remoto: defina E2E_CRON_SECRET com o valor do servidor testado.");
}

/** Data de nascimento de quem tem `age` anos hoje (AAAA-MM-DD). */
export function birthDateForAge(age: number): string {
  const [y, m, d] = todayInTestZone().split("-").map(Number) as [number, number, number];
  const date = new Date(Date.UTC(y - age, m - 1, d));
  date.setUTCDate(date.getUTCDate() - 10);
  return date.toISOString().slice(0, 10);
}

/** Data de hoje (AAAA-MM-DD) no fuso usado pelo navegador dos testes. */
export function todayInTestZone(offsetDays = 0): string {
  const now = new Date(Date.now() + offsetDays * 86_400_000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: E2E.timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}
