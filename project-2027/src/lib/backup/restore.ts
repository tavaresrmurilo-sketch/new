/**
 * Devolve uma cópia do banco (db-file.ts) a um banco PostgreSQL vazio. Tudo numa transação: ou volta
 * inteiro e conferido, ou nada muda. Recusa um banco que já tenha contas.
 */
import type { ClientBase } from "pg";
import { RowDigest, rowsOf, tableColumns, type OpenedCopy, type TableDigest } from "./db-file";

const q = (name: string) => `"${name.replace(/"/g, "")}"`;
const BATCH = 200;

export type RestoreReport = { linhas: number; tabelas: Record<string, TableDigest>; referencias: number };

export async function restoreDatabaseCopy(client: ClientBase, copy: OpenedCopy, log: (message: string) => void = () => undefined): Promise<RestoreReport> {
  await client.query("begin");
  try {
    await client.query("set local timezone = 'UTC'");
    const target = await tableColumns(client);
    if (!target.users) throw new Error("O banco de destino não tem as tabelas do app: aplique as migrations antes.");
    const { rows: people } = await client.query<{ n: number }>("select count(*)::int as n from users");
    if (people[0]!.n > 0) throw new Error("O banco de destino já tem contas. Restaure somente em um banco novo e vazio; nada foi alterado.");
    for (const [table, columns] of Object.entries(copy.header.colunas)) {
      const missing = columns.filter((c) => !target[table]?.includes(c));
      if (missing.length > 0) throw new Error(`A cópia é de uma versão mais nova do app: falta ${table}.${missing.join(", ")} no destino.`);
    }

    // Conteúdo embutido pelas migrations (exercícios, receitas): os ids da cópia é que valem.
    await client.query(`truncate ${Object.keys(target).map(q).join(", ")} cascade`);

    // As referências entre tabelas voltam no fim, conferindo todas as linhas de uma vez.
    const { rows: fks } = await client.query<{ t: string; name: string; def: string }>(
      `select conrelid::regclass::text as t, conname as name, pg_get_constraintdef(oid) as def from pg_constraint where contype = 'f' and connamespace = 'public'::regnamespace order by 1, 2`,
    );
    for (const f of fks) await client.query(`alter table ${f.t} drop constraint ${q(f.name)}`);

    const byTable = new Map<string, string[]>();
    for (const row of copy.rows) {
      const list = byTable.get(row.table);
      if (list) list.push(row.json);
      else byTable.set(row.table, [row.json]);
    }
    for (const [table, rows] of byTable) {
      const columns = copy.header.colunas[table];
      if (!columns) throw new Error(`Tabela desconhecida na cópia: ${table}`);
      const list = columns.map(q).join(", ");
      for (let i = 0; i < rows.length; i += BATCH) {
        await client.query(`insert into ${q(table)} (${list}) select ${list} from unnest($1::text[]) as j(r), jsonb_populate_record(null::${q(table)}, j.r::jsonb)`, [rows.slice(i, i + BATCH)]);
      }
      log(`${table}: ${rows.length}`);
    }
    for (const f of fks) await client.query(`alter table ${f.t} add constraint ${q(f.name)} ${f.def}`);

    // Contadores automáticos continuam depois do maior número já usado.
    const { rows: serials } = await client.query<{ t: string; c: string; s: string }>(
      `select table_name as t, column_name as c, pg_get_serial_sequence(quote_ident(table_name), column_name) as s from information_schema.columns
       where table_schema = 'public' and pg_get_serial_sequence(quote_ident(table_name), column_name) is not null`,
    );
    for (const s of serials) await client.query(`select setval($1::regclass, coalesce((select max(${q(s.c)}) from ${q(s.t)}), 0) + 1, false)`, [s.s]);

    // Conferência: cada tabela precisa ter exatamente o mesmo conteúdo registrado na cópia.
    const tabelas: Record<string, TableDigest> = {};
    for (const [table, expected] of Object.entries(copy.summary.tabelas)) {
      const digest = new RowDigest();
      for await (const row of rowsOf(client, table, copy.header.colunas[table]!)) digest.add(row);
      const got = digest.value();
      if (got.linhas !== expected.linhas || got.resumo !== expected.resumo) throw new Error(`Conferência falhou em ${table}: nada foi gravado.`);
      tabelas[table] = got;
    }
    await client.query("commit");
    return { linhas: copy.summary.linhas, tabelas, referencias: fks.length };
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    throw error;
  }
}
