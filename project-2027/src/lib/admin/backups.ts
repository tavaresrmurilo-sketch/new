import "server-only";
import { createHmac } from "node:crypto";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { keyFilePage, openKeys, parseKeyFile, sealKeys, type KeyValues } from "@/lib/backup/keys-file";
import { FILE_PREFIX } from "@/lib/brand";
import { availableKeyIds, currentKeyId, parseDataKey } from "@/lib/data-crypto";
import { db } from "@/lib/db";
import { adminAuditLog, dataKeys } from "@/lib/db/schema";
import type { SecurityEvent } from "./audit";
import { refusalReason, type CopiesStatus, type CopyRefusal, type RefusedAttempt } from "./copy-steps";

export type { CopiesStatus } from "./copy-steps";

/**
 * Cópias de segurança guardadas com quem administra: as chaves do servidor (cifradas com uma senha
 * que só a pessoa conhece) e o banco (cifrado com a chave de dados). Juntas, permitem refazer o app
 * mesmo perdendo a Vercel e a Neon. Ver docs/recuperacao-de-desastre.md.
 */

/** Só o que não dá para refazer. Chaves de provedores (Brevo, Google, Cloudflare...) são emitidas de novo em cada um. */
export const BACKUP_KEYS = [
  { name: "DATA_ENCRYPTION_KEY", use: "abre os dados pessoais cifrados e as cópias do banco" },
  { name: "DATA_ENCRYPTION_KEYS_OLD", use: "abre dados gravados com chaves anteriores" },
  { name: "APP_SECRET", use: "códigos de recuperação, autenticador e conexão com o Google Agenda" },
  { name: "VAPID_PUBLIC_KEY", use: "notificações nos aparelhos já autorizados" },
  { name: "VAPID_PRIVATE_KEY", use: "notificações nos aparelhos já autorizados" },
  { name: "VAPID_SUBJECT", use: "contato enviado aos serviços de notificação" },
] as const;

export type BackupKeyName = (typeof BACKUP_KEYS)[number]["name"];
export const DATABASE_COPY_MAX_AGE_DAYS = 7;

function serverKeys(): KeyValues {
  return Object.fromEntries(BACKUP_KEYS.map((k) => [k.name, process.env[k.name]?.trim() ?? ""]).filter(([, v]) => v !== ""));
}

/** Nomes das chaves presentes no servidor (nunca os valores). */
export function backupKeyNames(): string[] {
  return Object.keys(serverKeys());
}

/** Marca curta e irreversível do conjunto de chaves: diz se elas mudaram depois da última cópia. */
export function keysFingerprint(values: KeyValues = serverKeys()): string {
  const canonical = JSON.stringify(Object.entries(values).sort(([a], [b]) => (a < b ? -1 : 1)));
  return createHmac("sha256", canonical).update("p27:impressao-das-chaves:v1").digest("base64url").slice(0, 12);
}

/**
 * "nexvita-chaves-2027-01-15-21h54.html": com a hora, duas cópias do mesmo dia não se confundem.
 * As da prévia dizem que são da prévia: não servem para o app oficial.
 */
export function copyFileName(kind: "chaves" | "banco", now: Date): string {
  const stamp = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }).format(now).replace(" ", "-").replace(":", "h");
  return `${FILE_PREFIX}-${isPreview() ? "PREVIA-" : ""}${kind}-${stamp}.${kind === "chaves" ? "html" : "p27"}`;
}

/** Endereço de teste da Vercel, com outro banco e outras chaves. */
export const isPreview = () => process.env.VERCEL_ENV === "preview";

export type KeyCopy = { html: string; fileName: string; fingerprint: string; names: string[]; createdAt: string };

/** Cria o arquivo e já o abre com a mesma senha: só é entregue um arquivo que comprovadamente funciona. */
export async function createKeyCopy(passphrase: string, now = new Date()): Promise<KeyCopy> {
  const values = serverKeys();
  const html = keyFilePage(await sealKeys(values, passphrase, now));
  const written = parseKeyFile(html);
  const opened = written && (await openKeys(written, passphrase));
  if (!opened || keysFingerprint(opened) !== keysFingerprint(values)) throw new Error("O arquivo das chaves não abriu depois de criado.");
  return { html, fileName: copyFileName("chaves", now), fingerprint: keysFingerprint(values), names: Object.keys(values), createdAt: now.toISOString() };
}

export type KeyCheck = { name: string; state: "igual" | "diferente" | "falta_na_copia" | "so_na_copia" };
export type KeyCopyCheck =
  | { ok: false; reason: Extract<CopyRefusal, "arquivo" | "senha">; createdAt: string | null; madeHere: boolean }
  | { ok: true; createdAt: string; madeHere: boolean; items: KeyCheck[]; complete: boolean; fingerprint: string };

/**
 * Abre a cópia com a senha e compara com as chaves em uso, sem mostrar nenhum valor. A chave de
 * dados que conferir fica registrada: só então a proteção dos textos pode ser ligada em produção.
 */
export async function checkKeyCopy(text: string, passphrase: string, now = new Date()): Promise<KeyCopyCheck> {
  const file = parseKeyFile(text);
  if (!file) return { ok: false, reason: "arquivo", createdAt: null, madeHere: false };
  const [saved, madeHere] = await Promise.all([openKeys(file, passphrase), keyCopyMadeHere(file.criadoEm)]);
  if (!saved) return { ok: false, reason: "senha", createdAt: file.criadoEm, madeHere };
  const current = serverKeys();
  const names = BACKUP_KEYS.map((k) => k.name as string).filter((n) => current[n] || saved[n]);
  const items = names.map((name): KeyCheck => ({ name, state: !saved[name] ? "falta_na_copia" : !current[name] ? "so_na_copia" : saved[name] === current[name] ? "igual" : "diferente" }));

  const proven = [saved.DATA_ENCRYPTION_KEY, ...(saved.DATA_ENCRYPTION_KEYS_OLD ?? "").split(",")].flatMap((raw) => {
    try {
      return raw?.trim() ? [parseDataKey(raw).kid] : [];
    } catch {
      return [];
    }
  });
  const usable = new Set(availableKeyIds());
  for (const kid of new Set(proven)) {
    if (usable.has(kid)) await db.insert(dataKeys).values({ kid, backupVerifiedAt: now }).onConflictDoUpdate({ target: dataKeys.kid, set: { backupVerifiedAt: now } });
  }
  return { ok: true, createdAt: file.criadoEm, madeHere, items, complete: items.every((i) => i.state === "igual" || i.state === "so_na_copia"), fingerprint: keysFingerprint() };
}

/* ------------------------------ Situação atual ----------------------------- */

type CopyEvent = { at: Date; by: string | null; details: Record<string, unknown> };

const EVENTS = [
  "criou_copia_das_chaves",
  "recusou_copia_das_chaves",
  "conferiu_copia_das_chaves",
  "recusou_conferencia_das_chaves",
  "criou_copia_do_banco",
  "conferiu_copia_do_banco",
  "recusou_conferencia_do_banco",
] as const satisfies readonly SecurityEvent[];

/** O último registro de cada tipo. */
async function lastEvents(): Promise<Partial<Record<(typeof EVENTS)[number], CopyEvent>>> {
  const rows = await db
    .selectDistinctOn([adminAuditLog.action], { action: adminAuditLog.action, at: adminAuditLog.createdAt, by: adminAuditLog.adminEmail, details: adminAuditLog.details })
    .from(adminAuditLog)
    .where(inArray(adminAuditLog.action, [...EVENTS]))
    .orderBy(adminAuditLog.action, desc(adminAuditLog.createdAt), desc(adminAuditLog.id));
  return Object.fromEntries(rows.map(({ action, ...event }) => [action, event]));
}

/** A cópia do banco mais nova que alguém já conferiu (criar outra depois não desfaz a conferência). */
async function newestCheckedDatabaseCopy(): Promise<{ checkedAt: Date; copyAt: Date } | null> {
  const check = alias(adminAuditLog, "conferencia");
  const [row] = await db
    .select({ checkedAt: check.createdAt, copyAt: adminAuditLog.createdAt })
    .from(adminAuditLog)
    .innerJoin(check, and(eq(check.action, "conferiu_copia_do_banco"), sql`${check.details}->>'sha256' = ${adminAuditLog.details}->>'sha256'`))
    .where(eq(adminAuditLog.action, "criou_copia_do_banco"))
    .orderBy(desc(adminAuditLog.createdAt), desc(check.createdAt))
    .limit(1);
  return row ?? null;
}

const ageInDays = (at: Date, now: Date) => Math.floor((now.getTime() - at.getTime()) / 86_400_000);

/** A recusa só interessa enquanto a etapa não der certo depois dela. Registros antigos não tinham motivo. */
function refusedSince(refused: CopyEvent | undefined, successes: Array<CopyEvent | undefined>, unknown: CopyRefusal = "arquivo"): RefusedAttempt | null {
  if (!refused || successes.some((s) => s && s.at >= refused.at)) return null;
  return { at: refused.at, reason: refusalReason(refused.details.motivo) ?? unknown };
}

export async function copiesStatus(now = new Date()): Promise<CopiesStatus> {
  const kid = currentKeyId();
  const [last, checkedCopy, registered] = await Promise.all([
    lastEvents(),
    newestCheckedDatabaseCopy(),
    kid ? db.select().from(dataKeys).where(eq(dataKeys.kid, kid)).limit(1) : Promise.resolve([]),
  ]);
  const fingerprint = keysFingerprint();
  const keysMade = last.criou_copia_das_chaves;
  const keysChecked = last.conferiu_copia_das_chaves;
  const dbMade = last.criou_copia_do_banco;
  const databaseAgeDays = dbMade ? ageInDays(dbMade.at, now) : null;
  const recent = (at: Date) => ageInDays(at, now) <= DATABASE_COPY_MAX_AGE_DAYS;
  return {
    keys: keysChecked ? (keysChecked.details.impressao === fingerprint ? "conferida" : "desatualizada") : keysMade ? "nao_conferida" : "nenhuma",
    keysCreatedAt: keysMade?.at ?? null,
    keysCreatedCurrent: keysMade?.details.impressao === fingerprint,
    keysCheckedAt: keysChecked?.at ?? null,
    keysCreateRefused: refusedSince(last.recusou_copia_das_chaves, [keysMade], "token"),
    keysCheckRefused: refusedSince(last.recusou_conferencia_das_chaves, [keysChecked, keysMade]),
    dataKeyVerified: Boolean(registered[0]?.backupVerifiedAt),
    database: checkedCopy && recent(checkedCopy.copyAt) ? "conferida" : !dbMade ? "nenhuma" : recent(dbMade.at) ? "nao_conferida" : "atrasada",
    databaseCreatedAt: dbMade?.at ?? null,
    databaseRows: typeof dbMade?.details.registros === "number" ? dbMade.details.registros : null,
    databaseAgeDays,
    databaseCheckedAt: checkedCopy?.checkedAt ?? null,
    databaseCheckedCopyAt: checkedCopy?.copyAt ?? null,
    databaseCheckRefused: refusedSince(last.recusou_conferencia_do_banco, [last.conferiu_copia_do_banco, dbMade]),
  };
}

/**
 * Este arquivo das chaves foi criado neste painel? O arquivo e o registro têm o mesmo horário; os
 * registros mais antigos não o guardavam, e ficam poucos segundos depois dele.
 */
async function keyCopyMadeHere(createdAt: string): Promise<boolean> {
  const [row] = await db
    .select({ id: adminAuditLog.id })
    .from(adminAuditLog)
    .where(
      and(
        eq(adminAuditLog.action, "criou_copia_das_chaves"),
        sql`(${adminAuditLog.details}->>'criadaEm' = ${createdAt} or (${adminAuditLog.details}->>'criadaEm' is null and ${adminAuditLog.createdAt} between ${createdAt}::timestamptz and ${createdAt}::timestamptz + interval '1 minute'))`,
      ),
    )
    .limit(1);
  return Boolean(row);
}

/** A cópia do banco com este resumo (SHA-256 do arquivo) foi criada neste painel? */
export async function findDatabaseCopy(sha256: string): Promise<CopyEvent | null> {
  if (!/^[0-9a-f]{64}$/.test(sha256)) return null;
  const [row] = await db
    .select({ at: adminAuditLog.createdAt, by: adminAuditLog.adminEmail, details: adminAuditLog.details })
    .from(adminAuditLog)
    .where(and(eq(adminAuditLog.action, "criou_copia_do_banco"), sql`${adminAuditLog.details}->>'sha256' = ${sha256}`))
    .limit(1);
  return row ?? null;
}
