/**
 * Restaura a cópia cifrada do banco (Administração › Cópias) em um banco PostgreSQL novo e vazio.
 *
 *   DATABASE_URL=<banco novo> DATA_ENCRYPTION_KEY=<da cópia das chaves> npm run banco:restaurar -- copia.p27
 *
 * Aplica as migrations, confere o arquivo inteiro antes de gravar e compara cada tabela no fim. Se
 * algo falhar, nada muda no destino. Recusa um banco que já tenha contas. Passo a passo completo:
 * docs/recuperacao-de-desastre.md.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";
import { openDatabaseCopy } from "../src/lib/backup/db-file";
import { restoreDatabaseCopy } from "../src/lib/backup/restore";
import { poolOptions } from "../src/lib/db/pool";

async function main() {
  const file = process.argv[2];
  if (!file) throw new Error("Informe o arquivo: npm run banco:restaurar -- caminho/da/copia.p27");
  const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
  if (!url) throw new Error("Defina DATABASE_URL com o endereço do banco novo.");

  console.log("Conferindo o arquivo…");
  const copy = openDatabaseCopy(readFileSync(file));
  console.log(`Cópia de ${copy.header.criadoEm}: ${copy.summary.linhas} registros em ${Object.keys(copy.summary.tabelas).length} tabelas (versão ${copy.header.app}).`);

  const target = new URL(url);
  console.log(`Destino: ${target.hostname}${target.pathname}`);
  const pool = new Pool(poolOptions(url, { serverless: false }));
  try {
    // Um banco com tabelas que não são do app é de outro sistema: a restauração esvazia o destino.
    const { rows } = await pool.query<{ tabelas: number; do_app: boolean }>(
      "select (select count(*)::int from pg_tables where schemaname = 'public') as tabelas, to_regclass('drizzle.__drizzle_migrations') is not null as do_app",
    );
    if (rows[0]!.tabelas > 0 && !rows[0]!.do_app) throw new Error("O banco de destino já é usado por outro sistema. Crie um banco novo e vazio; nada foi alterado.");
    await migrate(drizzle({ client: pool }), { migrationsFolder: path.join(process.cwd(), "drizzle") });
    const client = await pool.connect();
    try {
      const report = await restoreDatabaseCopy(client, copy, (line) => console.log(`  ${line}`));
      console.log(`Pronto: ${report.linhas} registros restaurados e conferidos, ${report.referencias} referências entre tabelas validadas.`);
      console.log("Agora publique o app apontando para este banco (as mesmas chaves da cópia) e entre de novo: as sessões não fazem parte da cópia.");
      console.log(`Atenção: contas excluídas depois de ${copy.header.criadoEm} voltaram a existir. Veja em docs/recuperacao-de-desastre.md (Caso A) como refazer essas exclusões.`);
    } finally {
      client.release();
    }
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error("Não restaurado:", error instanceof Error ? error.message : error);
  process.exit(1);
});
