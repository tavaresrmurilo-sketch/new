/**
 * Recria o banco usado pelos testes ponta a ponta: cria o banco se ele não existir, apaga
 * todas as tabelas e aplica as migrations + conteúdo embutido (scripts/migrate.ts).
 * Por segurança, só aceita bancos cujo nome termina em "_test".
 */
import { execFileSync } from "node:child_process";
import { Client } from "pg";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não definida para os testes.");
  const target = new URL(url);
  const dbName = decodeURIComponent(target.pathname.replace(/^\//, ""));
  if (!/_test$/.test(dbName)) {
    throw new Error(`Recusado: o banco dos testes precisa terminar em "_test" (recebido "${dbName}"). Nada foi apagado.`);
  }
  if (!/^[a-z0-9_]+$/i.test(dbName)) throw new Error("Nome de banco inválido.");

  const admin = new URL(url);
  admin.pathname = "/postgres";
  const adminClient = new Client({ connectionString: admin.toString() });
  await adminClient.connect();
  const exists = await adminClient.query("select 1 from pg_database where datname = $1", [dbName]);
  if (exists.rowCount === 0) {
    await adminClient.query(`create database "${dbName}"`);
    console.log(`[e2e] banco ${dbName} criado`);
  }
  await adminClient.end();

  const client = new Client({ connectionString: url });
  await client.connect();
  await client.query("drop schema if exists drizzle cascade");
  await client.query("drop schema if exists public cascade");
  await client.query("create schema public");
  await client.end();
  console.log(`[e2e] banco ${dbName} limpo`);

  execFileSync("npx", ["tsx", "scripts/migrate.ts"], { stdio: "inherit", env: process.env });
}

main().catch((error) => {
  console.error("[e2e] falha ao preparar o banco:", error instanceof Error ? error.message : error);
  process.exit(1);
});
