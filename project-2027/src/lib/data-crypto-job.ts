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
import { hasPlainNumbers, HEALTH_GROUPS, type HealthGroup } from "@/lib/health-numbers";
import { safeErrorMessage } from "@/lib/safe-log";

/**
 * Converte o que já está no banco para o formato do modo atual (DATA_ENCRYPTION):
 *  - "ativa": cifra textos antigos e passa para a chave atual o que estiver com uma chave anterior;
 *  - "desfazer": volta tudo para texto comum.
 *
 * Os números de saúde (ver health-numbers.ts) passam das colunas comuns para o campo lacrado e voltam.
 *
 * Pode ser interrompida e repetida à vontade. Cada valor é cifrado, aberto e comparado com o original
 * antes de gravar, e só é gravado se a linha não mudou nesse meio-tempo: uma edição feita durante a
 * conversão nunca se perde. Não altera datas nem dispara notificações.
 */

/** Chave primária das tabelas que não usam "id". */
const PRIMARY_KEY: Record<string, string> = { profiles: "user_id", app_ratings: "user_id", google_accounts: "user_id" };
/** Dona da linha quando a tabela não tem "user_id" (as mensagens do suporte seguem a solicitação). */
const OWNER: Record<string, string> = { support_messages: "(select t.user_id from support_tickets t where t.id = x.ticket_id)" };

function name(identifier: string): SQL {
  if (!/^[a-z_]+$/.test(identifier)) throw new Error("Identificador inválido.");
  return sql.raw(`"${identifier}"`);
}

type Action = "cifrar" | "abrir";
const cell = (c: { column: string }) => sql`x.${name(c.column)}`;
const sealedColumn = (g: HealthGroup): ProtectedColumn => ({ table: g.table, column: g.column, kind: "json", byOwner: true });
/** Colunas convertidas uma a uma (os campos lacrados dos números de saúde têm conversão própria). */
const singleColumns = () => PROTECTED_COLUMNS.filter((c) => !HEALTH_GROUPS.some((g) => g.table === c.table && g.column === c.column));
/** Algum número do grupo está nas colunas comuns? */
const plainNumbers = (g: HealthGroup): SQL =>
  sql`(${sql.join(g.fields.map((f) => (f.empty === null ? sql`${cell(f)} is not null` : sql`${cell(f)} <> ${f.empty}::${sql.raw(f.type)}`)), sql` or `)})`;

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
function pendingCondition(c: ProtectedColumn, action: Action, kid: string | null): SQL {
  if (action === "abrir") return sql`(${cell(c)} is not null and ${head(c, ENVELOPE_PREFIX.length)} = ${ENVELOPE_PREFIX})`;
  const prefix = `${ENVELOPE_PREFIX}${kid}.`;
  return sql`(${cell(c)} is not null and ${filled(c)} and ${head(c, prefix.length)} <> ${prefix})`;
}

function pendingGroup(g: HealthGroup, action: Action, kid: string | null): SQL {
  const sealed = pendingCondition(sealedColumn(g), action, kid);
  return action === "abrir" ? sealed : sql`(${plainNumbers(g)} or ${sealed})`;
}

const SQL_CAST: Record<ColumnKind, string> = { texto: "text", json: "jsonb", lista: "text[]" };

function param(kind: ColumnKind, value: unknown): SQL {
  if (kind === "json") return sql`${value === null ? null : JSON.stringify(value)}::jsonb`;
  if (kind === "lista") return sql`array[${sql.join((value as string[]).map((v) => sql`${v}`), sql`, `)}]::text[]`;
  return sql`${value}::${sql.raw(SQL_CAST.texto)}`;
}

type Change = { column: string; from: SQL; to: SQL };
/** Uma passada por uma tabela: o que ler, o que falta converter e como converter cada linha. */
type Work = {
  table: string;
  columns: string[];
  byOwner: boolean;
  pending: SQL;
  convert: (row: Record<string, unknown>, owner: string | null) => { changes: Change[]; values: number; failed: number };
};

function columnWork(action: Action, kid: string | null): Work[] {
  const all = singleColumns();
  return [...new Set(all.map((c) => c.table))].map((table) => {
    const columns = all.filter((c) => c.table === table);
    return {
      table,
      columns: columns.map((c) => c.column),
      byOwner: columns.some((c) => c.byOwner),
      pending: sql.join(columns.map((c) => pendingCondition(c, action, kid)), sql` or `),
      convert: (row, owner) => {
        const changes: Change[] = [];
        let failed = 0;
        for (const c of columns) {
          const from = row[c.column];
          const next = convertValue(c, c.byOwner ? owner : null, from, action, kid);
          if (next === "falhou") failed++;
          else if (next !== null) changes.push({ column: c.column, from: param(c.kind, from), to: param(c.kind, next.value) });
        }
        return { changes, values: changes.length, failed };
      },
    };
  });
}

function healthWork(action: Action, kid: string | null): Work[] {
  return HEALTH_GROUPS.map((g) => ({
    table: g.table,
    columns: [g.column, ...g.fields.map((f) => f.column)],
    byOwner: true,
    pending: pendingGroup(g, action, kid),
    convert: (row, owner) => {
      const next = convertGroup(g, owner, row, action);
      if (next === "falhou") return { changes: [], values: 0, failed: 1 };
      const field = (f: HealthGroup["fields"][number], value: unknown) => sql`${value}::${sql.raw(f.type)}`;
      return {
        changes: [
          { column: g.column, from: param("json", row[g.column]), to: param("json", next.sealed) },
          ...g.fields.map((f) => ({ column: f.column, from: field(f, row[f.column]), to: field(f, next.sealed === null ? next.values[f.property] : f.empty) })),
        ],
        values: 1,
        failed: 0,
      };
    },
  }));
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

  for (const { table, columns, byOwner, pending, convert } of [...columnWork(action, kid), ...healthWork(action, kid)]) {
    const pk = name(PRIMARY_KEY[table] ?? "id");
    const owner = OWNER[table] ? sql.raw(OWNER[table]) : sql`x.user_id`;
    let cursor: string | null = null;
    while (Date.now() < deadline) {
      const rows: Array<Record<string, unknown>> = (
        await db.execute<Record<string, unknown>>(sql`
          select x.${pk}::text as pk_, ${byOwner ? sql`${owner}::text` : sql`null::text`} as owner_, ${sql.join(columns.map((column) => cell({ column })), sql`, `)}
          from ${name(table)} x
          where (${pending}) ${cursor === null ? sql`` : sql`and x.${pk} > ${cursor}::uuid`}
          order by x.${pk} limit ${batch}::int
        `)
      ).rows;
      for (const row of rows) {
        cursor = String(row.pk_);
        const result = convert(row, byOwner ? String(row.owner_) : null);
        failed += result.failed;
        if (result.changes.length === 0) continue;
        const done = await db.execute(sql`
          update ${name(table)} set ${sql.join(result.changes.map(({ column, to }) => sql`${name(column)} = ${to}`), sql`, `)}
          where ${pk} = ${cursor}::uuid and ${sql.join(result.changes.map(({ column, from }) => sql`${name(column)} is not distinct from ${from}`), sql` and `)}
        `);
        if ((done.rowCount ?? 0) > 0) converted += result.values;
      }
      if (rows.length < batch) break;
    }
  }
  const pending = await countPending(action, kid);
  await refreshKeyRegistry();
  return { mode, converted, failed, pending };
}

/** Novo valor já conferido, null quando não há o que mudar, ou "falhou" (fica como está). */
function convertValue(c: ProtectedColumn, owner: string | null, from: unknown, action: Action, kid: string | null): { value: unknown } | "falhou" | null {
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

/** Números de saúde de uma linha já conferidos: para lacrar (`sealed`) ou para as colunas comuns. */
function convertGroup(g: HealthGroup, owner: string | null, row: Record<string, unknown>, action: Action): { sealed: unknown; values: Record<string, unknown> } | "falhou" {
  const context = `${g.table}.${g.column}`;
  try {
    // Coluna comum preenchida é a gravação mais recente (ver health-numbers.ts).
    const values = (
      hasPlainNumbers(g, row, "column") ? Object.fromEntries(g.fields.map((f) => [f.property, row[f.column]])) : fromStored(context, owner, "json", row[g.column])
    ) as Record<string, unknown>;
    if (action === "abrir") return { sealed: null, values };
    const sealed = toStored(context, owner, "json", values, "cifrar");
    if (!isDeepStrictEqual(fromStored(context, owner, "json", sealed), values)) throw new Error(`Conferência falhou em ${context}.`);
    return { sealed, values };
  } catch (error) {
    console.error("[criptografia]", safeErrorMessage(error));
    return "falhou";
  }
}

async function countPending(action: Action, kid: string | null): Promise<number> {
  const parts = [
    ...singleColumns().map((c) => sql`select count(*)::int as n from ${name(c.table)} x where ${pendingCondition(c, action, kid)}`),
    ...HEALTH_GROUPS.map((g) => sql`select count(*)::int as n from ${name(g.table)} x where ${pendingGroup(g, action, kid)}`),
  ];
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
  const kidOf = (c: ProtectedColumn) => {
    const start = head(c, ENVELOPE_PREFIX.length + 8);
    return sql`case when left(${start}, ${ENVELOPE_PREFIX.length}::int) = ${ENVELOPE_PREFIX} then substr(${start}, ${ENVELOPE_PREFIX.length + 1}::int, 8) else '' end`;
  };
  const parts = [
    ...singleColumns().map((c) => sql`select ${kidOf(c)} as kid from ${name(c.table)} x where ${cell(c)} is not null and ${filled(c)}`),
    ...HEALTH_GROUPS.map((g) => sql`select case when ${plainNumbers(g)} then '' else ${kidOf(sealedColumn(g))} end as kid from ${name(g.table)} x where ${plainNumbers(g)} or ${cell(g)} is not null`),
  ];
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
