import { execFileSync } from "node:child_process";

/** Recria o banco de integração (reaproveita o preparo dos testes ponta a ponta). */
export default function setup() {
  const url = process.env.INTEGRATION_DATABASE_URL ?? "postgresql://p27:p27@localhost:5432/project2027_integration_test";
  execFileSync("npx", ["tsx", "tests/e2e/reset-db.ts"], {
    stdio: "inherit",
    env: { ...process.env, DATABASE_URL: url, APP_SECRET: "integration-only-secret-0123456789abcdef" },
  });
}
