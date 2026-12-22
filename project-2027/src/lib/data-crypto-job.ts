import "server-only";
import { isDeepStrictEqual } from "node:util";
import { eq, inArray, sql, type SQL } from "drizzle-orm";
import {
  currentKeyId,
  encryptionMode,
  ENVELOPE_PREFIX,
  fromStored,
  PROTECTED_COLUMNS,
  storedEnvelope,
  toStored,
  type ColumnKind,
  type EncryptionMode,
  type ProtectedColumn,
} from "@/lib/data-crypto";
import { db } from "@/lib/db";
import { dataKeys } from "@/lib/db/schema";
import { safeErrorMessage } from "@/lib/safe-log";

/**
 * Converte o que já está no banco para o formato do modo atual (DATA_ENCRYPTION):
 *  - "ativa": cifra textos antigos e passa para a chave atual o que estiver com uma chave anterior;
 *  - "desfazer": volta tudo para texto comum.
 *
 * Pode ser interrompida e repetida à vontade. Cada valor é cifrado, aberto e comparado com o original
 * antes de gravar, e só é gravado se a linha não mudou nesse meio-tempo: uma edição feita durante a
 * conversão nunca se perde. Não altera datas nem dispara notificações.
 */

/** Chave primária das tabelas que não usam "id". */
const PRIMARY_KEY: Record<string, string> = { profiles: "user_id", app_ratings: "user_id" };
/** Dona da linha quando a tabela não tem "user_id" (as mensagens do suporte seguem a solicitação). */
const OWNER: Record<string, string> = { support_messages: "(select t.user_id from support_tickets t where t.id = x.ticket_id)" };

function name(identifier: string): SQL {
  if (!/^[a-z_]+$/.test(identifier)) throw new Error("Identificador inválido.");
  return sql.raw(`"${identifier}"`);
}

const cell = (c: ProtectedColumn) => sql`x.${name(c.column)}`;

/** Início do valor guardado (onde fica o envelope), em cada formato de coluna. */
function head(c: ProtectedColumn, length: number): SQL {
  if (c.kind === "json") return sql`case when jsonb_typeof(${cell(c)}) = 'string' then left(${cell(c)} #>> '{}', ${length}::int) else '' end`;
  if (c.kind === "lista") return sql`case when cardinality(${cell(c)}) = 1 then left(${cell(c)}[1], ${length}::int) else '' end`;
  return sql`left(${cell(c)}, ${length}::int)`;
}

function filled(c: ProtectedColumn): SQL {
  if (c.kind === "json") return sql`${cell(c)} not in ('[]'::jsonb, '{}'::jsonb)`;
  if (c.kind === "lista") return sql`cardinality(${cell(c)}) > 0`;
  return sql`${cell(c)} <> ''`;
}

/** O valor ainda não está no formato do modo atual? */
function pendingCondition(c: ProtectedColumn, action: "cifrar" | "abrir", kid: string | null): SQL {
  if (action === "abrir") return sql`(${cell(c)} is not null and ${head(c, ENVELOPE_PREFIX.length)} = ${ENVELOPE_PREFIX})`;
  const prefix = `${ENVELOPE_PREFIX}${kid}.`;
  return sql`(${cell(c)} is not null and ${filled(c)} and ${head(c, prefix.length)} <> ${prefix})`;
}

const SQL_CAST: Record<ColumnKind, string> = { texto: "text", json: "jsonb", lista: "text[]" };

function param(kind: ColumnKind, value: unknown): SQL {
  if (kind === "json") return sql`${JSON.stringify(value)}::jsonb`;
  if (kind === "lista") return sql`array[${sql.join((value as string[]).map((v) => sql`${v}`), sql`, `)}]::text[]`;
  return sql`${value}::${sql.raw(SQL_CAST.texto)}`;
}

function byTable(): Map<string, ProtectedColumn[]> {
  const tables = new Map<string, ProtectedColumn[]>();
  for (const c of PROTECTED_COLUMNS) tables.set(c.table, [...(tables.get(c.table) ?? []), c]);
  return tables;
}

export type ConversionResult = {
  mode: EncryptionMode;
  converted: number;
  /** Valores que não puderam ser conferidos ou abertos (continuam como estavam). */
  failed: number;
  pending: number;
};

/** Converte até o tempo acabar; o que faltar continua na próxima execução. */
export async function convertProtectedData(options: { budgetMs?: number; batch?: number } = {}): Promise<ConversionResult> {
  const mode = encryptionMode();
  if (mode === "inativa") {
    // Mesmo desligada, a chave pode já guardar algum texto que imita o formato cifrado (ver toStored).
    if (currentKeyId()) await refreshKeyRegistry();
    return { mode, converted: 0, failed: 0, pending: 0 };
  }
  const action = mode === "ativa" ? "cifrar" : "abrir";
  const kid = currentKeyId();
  if (action === "cifrar" && !kid) throw new Error("DATA_ENCRYPTION=ativa exige DATA_ENCRYPTION_KEY.");
  const deadline = Date.now() + (options.budgetMs ?? 20_000);
  const batch = options.batch ?? 200;
  let converted = 0;
  let failed = 0;

  for (const [table, columns] of byTable()) {
    const pk = name(PRIMARY_KEY[table] ?? "id");
    const owner = OWNER[table] ? sql.raw(OWNER[table]) : sql`x.user_id`;
    const needsOwner = columns.some((c) => c.byOwner);
    const pending = sql.join(columns.map((c) => pendingCondition(c, action, kid)), sql` or `);
    let cursor: string | null = null;
    while (Date.now() < deadline) {
      const rows: Array<Record<string, unknown>> = (
        await db.execute<Record<string, unknown>>(sql`
          select x.${pk}::text as pk_, ${needsOwner ? sql`${owner}::text` : sql`null::text`} as owner_, ${sql.join(columns.map(cell), sql`, `)}
          from ${name(table)} x
          where (${pending}) ${cursor === null ? sql`` : sql`and x.${pk} > ${cursor}::uuid`}
          order by x.${pk} limit ${batch}::int
        `)
      ).rows;
      for (const row of rows) {
        cursor = String(row.pk_);
        const changes: Array<{ c: ProtectedColumn; from: unknown; to: unknown }> = [];
        for (const c of columns) {
          const from = row[c.column];
          const next = convertValue(c, c.byOwner ? String(row.owner_) : null, from, action, kid);
          if (next === "falhou") failed++;
          else if (next !== null) changes.push({ c, from, to: next.value });
        }
        if (changes.length === 0) continue;
        const done = await db.execute(sql`
          update ${name(table)} set ${sql.join(changes.map(({ c, to }) => sql`${name(c.column)} = ${param(c.kind, to)}`), sql`, `)}
          where ${pk} = ${cursor}::uuid and ${sql.join(changes.map(({ c, from }) => sql`${name(c.column)} is not distinct from ${param(c.kind, from)}`), sql` and `)}
        `);
        if ((done.rowCount ?? 0) > 0) converted += changes.length;
      }
      if (rows.length < batch) break;
    }
  }
  const pending = await countPending(action, kid);
  await refreshKeyRegistry();
  return { mode, converted, failed, pending };
}

/** Novo valor já conferido, null quando não há o que mudar, ou "falhou" (fica como está). */
function convertValue(c: ProtectedColumn, owner: string | null, from: unknown, action: "cifrar" | "abrir", kid: string | null): { value: unknown } | "falhou" | null {
  if (from === null || from === undefined) return null;
  const context = `${c.table}.${c.column}`;
  const envelope = storedEnvelope(c.kind, from);
  if (action === "cifrar" ? envelope?.startsWith(`${ENVELOPE_PREFIX}${kid}.`) : envelope === null) return null;
  try {
    const plain = fromStored(context, owner, c.kind, from);
    const value = toStored(context, owner, c.kind, plain, action);
    if (isDeepStrictEqual(value, from)) return null;
    // Texto digitado que imita o formato cifrado volta com um espaço na frente (ver toStored).
    const expected = action === "abrir" && storedEnvelope(c.kind, plain) ? value : plain;
    if (!isDeepStrictEqual(fromStored(context, owner, c.kind, value), expected)) throw new Error(`Conferência falhou em ${context}.`);
    return { value };
  } catch (error) {
    console.error("[criptografia]", safeErrorMessage(error));
    return "falhou";
  }
}

async function countPending(action: "cifrar" | "abrir", kid: string | null): Promise<number> {
  const parts = PROTECTED_COLUMNS.map((c) => sql`select count(*)::int as n from ${name(c.table)} x where ${pendingCondition(c, action, kid)}`);
  const result = await db.execute<{ n: number }>(sql`select coalesce(sum(n), 0)::int as n from (${sql.join(parts, sql` union all `)}) q`);
  return Number(result.rows[0]?.n ?? 0);
}

export type EncryptionStatus = {
  mode: EncryptionMode;
  kid: string | null;
  /** Valores preenchidos nas colunas protegidas: cifrados e ainda em texto comum. */
  encrypted: number;
  plain: number;
  /** Quantos valores cada chave ainda abre. */
  byKey: Record<string, number>;
};

/** Situação da criptografia para o painel: só contagens, nenhum conteúdo. */
export async function encryptionStatus(): Promise<EncryptionStatus> {
  const parts = PROTECTED_COLUMNS.map((c) => {
    const start = head(c, ENVELOPE_PREFIX.length + 8);
    return sql`select case when left(${start}, ${ENVELOPE_PREFIX.length}::int) = ${ENVELOPE_PREFIX} then substr(${start}, ${ENVELOPE_PREFIX.length + 1}::int, 8) else '' end as kid
      from ${name(c.table)} x where ${cell(c)} is not null and ${filled(c)}`;
  });
  const result = await db.execute<{ kid: string; n: number }>(sql`select kid, count(*)::int as n from (${sql.join(parts, sql` union all `)}) q group by kid`);
  const byKey: Record<string, number> = {};
  let plain = 0;
  let encrypted = 0;
  for (const row of result.rows) {
    if (row.kid === "") plain += Number(row.n);
    else {
      byKey[row.kid] = Number(row.n);
      encrypted += Number(row.n);
    }
  }
  return { mode: encryptionMode(), kid: currentKeyId(), encrypted, plain, byKey };
}

/** Registro das chaves em uso: marca como aposentada a que não abre mais nenhum dado. */
export async function refreshKeyRegistry(now = new Date()): Promise<void> {
  const { byKey, kid, mode } = await encryptionStatus();
  const inUse = new Set(Object.keys(byKey));
  if (mode === "ativa" && kid) inUse.add(kid);
  if (inUse.size > 0) {
    await db.insert(dataKeys).values([...inUse].map((k) => ({ kid: k }))).onConflictDoNothing();
    await db.update(dataKeys).set({ retiredAt: null }).where(inArray(dataKeys.kid, [...inUse]));
  }
  const registered = await db.select().from(dataKeys);
  for (const row of registered) {
    if (!inUse.has(row.kid) && !row.retiredAt) await db.update(dataKeys).set({ retiredAt: now }).where(eq(dataKeys.kid, row.kid));
  }
}
