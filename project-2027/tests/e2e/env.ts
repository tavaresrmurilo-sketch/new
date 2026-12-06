import path from "node:path";

/** Configuração compartilhada pelos testes ponta a ponta (sem segredos reais). */
const port = Number(process.env.E2E_PORT ?? 3300);

export const E2E = {
  port,
  baseURL: `http://localhost:${port}`,
  databaseUrl: process.env.E2E_DATABASE_URL ?? "postgresql://p27:p27@localhost:5432/project2027_test",
  timezone: "America/Sao_Paulo",
  signupCode: "convite-e2e",
  cronSecret: "e2e-cron-secret-0123456789abcdef",
  // Sessão do atleta salva pelo auth.setup.ts (fora do git).
  storageState: path.resolve(process.cwd(), "tests/e2e/.auth/atleta.json"),
  athlete: {
    name: "Rafa Teste",
    email: "atleta.e2e@example.com",
    password: "saltos-2027-ok",
    club: "Clube Aquático Teste",
    coach: "Prof. Marina",
  },
};

/** Data de hoje (AAAA-MM-DD) no fuso usado pelo navegador dos testes. */
export function todayInTestZone(offsetDays = 0): string {
  const now = new Date(Date.now() + offsetDays * 86_400_000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: E2E.timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}
