/**
 * Cópia do banco cifrada, para guardar fora da Neon e da Vercel. Uma foto única e coerente de todas
 * as tabelas (menos as descartáveis), que `npm run banco:restaurar` devolve a um banco vazio.
 *
 * Arquivo: "P27BANCO1\\n" | tamanho do cabeçalho (4 bytes) | cabeçalho JSON | gzip cifrado | selo (16).
 * AES-256-GCM com chave derivada da DATA_ENCRYPTION_KEY por HKDF; o cabeçalho (sem dados pessoais)
 * faz parte do selo. Sem a cópia das chaves, o arquivo é ilegível.
 *
 * As linhas passam pelo próprio Postgres como texto JSON, sem interpretação no caminho: nenhum
 * número, data ou acento muda. Sem "server-only": também é usado por scripts/restaurar-banco.ts.
 */
import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from "node:crypto";
import { pipeline, Readable, Transform } from "node:stream";
import { createGzip, gunzipSync } from "node:zlib";
import type { ClientBase, PoolClient } from "pg";
import { APP_NAME } from "@/lib/brand";
import { databaseCopyKey } from "../data-crypto";
import { DATABASE_COPY_MAGIC } from "./file-kind";

const MAGIC = Buffer.from(DATABASE_COPY_MAGIC, "utf8");
const TAG = 16;
const BATCH = 500;
/** As linhas vão para o compressor em blocos: uma a uma, um banco grande não caberia no tempo máximo da hospedagem. */
const BLOCK_CHARS = 64 * 1024;

/**
 * Tabelas que não vão para a cópia. Todas as outras vão, inclusive as que vierem a existir
 * (tests/integration/copias.test.ts compara com o banco).
 */
export const NOT_COPIED: Record<string, string> = {
  sessions: "sessões abertas: depois de uma perda, todos entram de novo",
  webauthn_challenges: "desafios de 5 minutos",
  login_codes: "códigos de acesso de 10 minutos",
  email_tokens: "links de uso único dos e-mails",
  auth_attempts: "contagem de tentativas dos limites",
  action_quota: "contagem de alterações do dia, por conta",
  cron_locks: "travas das tarefas agendadas",
  cron_runs: "histórico de execuções das tarefas agendadas",
  error_log: "registro de erros (30 dias)",
  email_log: "registro de envios de e-mail (90 dias)",
  food_products: "cache público de códigos de barras",
};

export type CopyHeader = {
  criadoEm: string;
  /** Identificador da chave (não é segredo): diz qual chave abre o arquivo. */
  kid: string;
  sal: string;
  iv: string;
  app: string;
  /** Migrations aplicadas no banco de origem. */
  migracoes: number;
  colunas: Record<string, string[]>;
};

export type TableDigest = { linhas: number; resumo: string };
export type CopySummary = { tabelas: Record<string, TableDigest>; linhas: number };
export type CopyResult = CopySummary & { sha256: string; bytes: number };

const ident = (name: string) => {
  if (!/^[a-z_][a-z0-9_]*$/.test(name)) throw new Error(`Nome de tabela ou coluna inesperado: ${name}`);
  return `"${name}"`;
};

const deriveKey = (master: Buffer, salt: string) => Buffer.from(hkdfSync("sha256", master, Buffer.from(salt, "base64url"), "p27:copia-do-banco:v1", 32));

/** Resumo que não depende da ordem das linhas (soma dos SHA-256): a cópia e o banco restaurado precisam dar o mesmo. */
export class RowDigest {
  rows = 0;
  readonly #acc = Buffer.alloc(32);
  add(row: string): void {
    this.rows++;
    const h = createHash("sha256").update(row, "utf8").digest();
    for (let i = 31, carry = 0; i >= 0; i--) {
      const sum = this.#acc[i]! + h[i]! + carry;
      this.#acc[i] = sum & 255;
      carry = sum >> 8;
    }
  }
  value(): TableDigest {
    return { linhas: this.rows, resumo: this.#acc.toString("hex") };
  }
}

export async function tableColumns(client: ClientBase): Promise<Record<string, string[]>> {
  const { rows } = await client.query<{ t: string; c: string }>(
    `select c.relname as t, a.attname as c from pg_attribute a join pg_class c on c.oid = a.attrelid join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'r' and a.attnum > 0 and not a.attisdropped order by c.relname, a.attnum`,
  );
  const out: Record<string, string[]> = {};
  for (const r of rows) (out[r.t] ??= []).push(r.c);
  return out;
}

/** Linhas de uma tabela como texto JSON do Postgres, em lotes. Precisa estar numa transação. */
export async function* rowsOf(client: ClientBase, table: string, columns: string[]): AsyncGenerator<string> {
  await client.query(`declare p27_copia no scroll cursor for select to_jsonb(q)::text as r from (select ${columns.map(ident).join(", ")} from ${ident(table)}) q`);
  for (;;) {
    const { rows } = await client.query<{ r: string }>(`fetch ${BATCH} from p27_copia`);
    for (const row of rows) yield row.r;
    if (rows.length < BATCH) break;
  }
  await client.query("close p27_copia");
}

/**
 * Gera o arquivo aos poucos (não guarda o banco na memória). `onDone` recebe o resumo do que foi
 * gravado e roda antes de o último pedaço (com o selo) sair: se falhar, a cópia fica incompleta. A
 * conexão é devolvida ao terminar, falhar ou ser cancelada.
 */
export async function databaseCopyStream(client: PoolClient, options: { app: string; now?: Date; onDone?: (result: CopyResult) => Promise<void> }): Promise<Readable> {
  let released = false;
  const release = async (error?: Error) => {
    if (released) return;
    released = true;
    if (!error) await client.query("rollback").catch(() => undefined);
    client.release(error);
  };
  try {
    const { kid, key: master } = databaseCopyKey();
    // Uma única foto do banco, só leitura; UTC para o texto das datas não depender da conexão.
    await client.query("begin isolation level repeatable read read only");
    await client.query("set local timezone = 'UTC'");
    const all = await tableColumns(client);
    const colunas = Object.fromEntries(Object.entries(all).filter(([t]) => !(t in NOT_COPIED)));
    const applied = await client.query<{ n: number }>("select count(*)::int as n from drizzle.__drizzle_migrations");
    const header: CopyHeader = {
      criadoEm: (options.now ?? new Date()).toISOString(),
      kid,
      sal: randomBytes(16).toString("base64url"),
      iv: randomBytes(12).toString("base64url"),
      app: options.app,
      migracoes: applied.rows[0]!.n,
      colunas,
    };
    const headerBytes = Buffer.from(JSON.stringify(header), "utf8");
    const size = Buffer.alloc(4);
    size.writeUInt32BE(headerBytes.length);
    const start = Buffer.concat([MAGIC, size, headerBytes]);

    const cipher = createCipheriv("aes-256-gcm", deriveKey(master, header.sal), Buffer.from(header.iv, "base64url"));
    cipher.setAAD(start);
    const hash = createHash("sha256").update(start);
    let bytes = start.length;
    const summary: CopySummary = { tabelas: {}, linhas: 0 };

    const lines = async function* () {
      let block = "";
      for (const [table, columns] of Object.entries(colunas)) {
        const digest = new RowDigest();
        for await (const row of rowsOf(client, table, columns)) {
          digest.add(row);
          block += `${table}\t${row}\n`;
          if (block.length < BLOCK_CHARS) continue;
          yield block;
          block = "";
        }
        summary.tabelas[table] = digest.value();
        summary.linhas += digest.rows;
      }
      yield `${block}#fim\t${JSON.stringify(summary)}\n`;
    };
    let started = false;
    const sealed = new Transform({
      transform(chunk: Buffer, _encoding, callback) {
        if (!started) {
          started = true;
          this.push(start);
        }
        const out = cipher.update(chunk);
        hash.update(out);
        bytes += out.length;
        callback(null, out);
      },
      flush(callback) {
        const end = Buffer.concat([cipher.final(), cipher.getAuthTag()]);
        hash.update(end);
        release()
          .then(() => options.onDone?.({ ...summary, sha256: hash.digest("hex"), bytes: bytes + end.length }))
          .then(() => callback(null, end), callback);
      },
    });
    pipeline(Readable.from(lines()), createGzip({ level: 9 }), sealed, (error) => {
      if (error) void release(error);
    });
    return sealed;
  } catch (error) {
    await release(error as Error);
    throw error;
  }
}

export type OpenedCopy = { header: CopyHeader; rows: Array<{ table: string; json: string }>; summary: CopySummary };

/** Só o cabeçalho (não cifrado): serve para dizer qual chave abre o arquivo. */
export function readCopyHeader(file: Buffer): { header: CopyHeader; bodyStart: number } {
  if (file.length < MAGIC.length + 4 + TAG || !file.subarray(0, MAGIC.length).equals(MAGIC)) throw new Error(`Este arquivo não é uma cópia do banco do ${APP_NAME}.`);
  const size = file.readUInt32BE(MAGIC.length);
  const bodyStart = MAGIC.length + 4 + size;
  if (size > 5_000_000 || file.length < bodyStart + TAG) throw new Error("Cópia do banco incompleta ou alterada.");
  return { header: JSON.parse(file.subarray(MAGIC.length + 4, bodyStart).toString("utf8")) as CopyHeader, bodyStart };
}

/** Confere o selo do arquivo inteiro e só então devolve as linhas. */
export function openDatabaseCopy(file: Buffer): OpenedCopy {
  const { header, bodyStart } = readCopyHeader(file);
  const { key: master } = databaseCopyKey(header.kid);
  const decipher = createDecipheriv("aes-256-gcm", deriveKey(master, header.sal), Buffer.from(header.iv, "base64url"), { authTagLength: TAG });
  decipher.setAAD(file.subarray(0, bodyStart));
  decipher.setAuthTag(file.subarray(file.length - TAG));
  let packed: Buffer;
  try {
    packed = Buffer.concat([decipher.update(file.subarray(bodyStart, file.length - TAG)), decipher.final()]);
  } catch {
    throw new Error("Cópia do banco alterada, incompleta ou de outra chave.");
  }
  const rows: OpenedCopy["rows"] = [];
  let summary: CopySummary | null = null;
  for (const line of gunzipSync(packed).toString("utf8").split("\n")) {
    if (!line) continue;
    const tab = line.indexOf("\t");
    const table = line.slice(0, tab);
    const json = line.slice(tab + 1);
    if (table === "#fim") summary = JSON.parse(json) as CopySummary;
    else rows.push({ table, json });
  }
  if (!summary || summary.linhas !== rows.length) throw new Error("Cópia do banco incompleta.");
  return { header, rows, summary };
}
