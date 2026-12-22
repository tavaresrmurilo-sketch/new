import "server-only";
import { createHmac } from "node:crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import { keyFilePage, openKeys, parseKeyFile, sealKeys, type KeyValues } from "@/lib/backup/keys-file";
import { availableKeyIds, currentKeyId, parseDataKey } from "@/lib/data-crypto";
import { db } from "@/lib/db";
import { adminAuditLog, dataKeys } from "@/lib/db/schema";
import type { SecurityEvent } from "./audit";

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

const dayInSaoPaulo = (now: Date) => new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo", dateStyle: "short" }).format(now);

export async function createKeyCopy(passphrase: string, now = new Date()): Promise<{ html: string; fileName: string; fingerprint: string; names: string[] }> {
  const values = serverKeys();
  const file = await sealKeys(values, passphrase, now);
  return { html: keyFilePage(file), fileName: `project-2027-chaves-${dayInSaoPaulo(now)}.html`, fingerprint: keysFingerprint(values), names: Object.keys(values) };
}

export type KeyCheck = { name: string; state: "igual" | "diferente" | "falta_na_copia" | "so_na_copia" };
export type KeyCopyCheck = { ok: false; error: string } | { ok: true; createdAt: string; items: KeyCheck[]; complete: boolean; fingerprint: string };

/**
 * Abre a cópia com a senha e compara com as chaves em uso, sem mostrar nenhum valor. A chave de
 * dados que conferir fica registrada: só então a proteção dos textos pode ser ligada em produção.
 */
export async function checkKeyCopy(text: string, passphrase: string, now = new Date()): Promise<KeyCopyCheck> {
  const file = parseKeyFile(text);
  if (!file) return { ok: false, error: "Este arquivo não é uma cópia das chaves do PROJECT 2027." };
  const saved = await openKeys(file, passphrase);
  if (!saved) return { ok: false, error: "Senha incorreta ou arquivo alterado." };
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
  return { ok: true, createdAt: file.criadoEm, items, complete: items.every((i) => i.state === "igual" || i.state === "so_na_copia"), fingerprint: keysFingerprint() };
}

/* ------------------------------ Situação atual ----------------------------- */

type CopyEvent = { at: Date; by: string | null; details: Record<string, unknown> };

async function lastEvent(action: SecurityEvent): Promise<CopyEvent | null> {
  const [row] = await db
    .select({ at: adminAuditLog.createdAt, by: adminAuditLog.adminEmail, details: adminAuditLog.details })
    .from(adminAuditLog)
    .where(eq(adminAuditLog.action, action))
    .orderBy(desc(adminAuditLog.createdAt), desc(adminAuditLog.id))
    .limit(1);
  return row ?? null;
}

export type CopiesStatus = {
  keys: "nenhuma" | "nao_conferida" | "desatualizada" | "conferida";
  keysCreatedAt: Date | null;
  keysCheckedAt: Date | null;
  dataKeyVerified: boolean;
  databaseCreatedAt: Date | null;
  databaseRows: number | null;
  databaseCheckedAt: Date | null;
  databaseAgeDays: number | null;
};

export async function copiesStatus(now = new Date()): Promise<CopiesStatus> {
  const kid = currentKeyId();
  const [keysMade, keysChecked, dbMade, dbChecked, registered] = await Promise.all([
    lastEvent("criou_copia_das_chaves"),
    lastEvent("conferiu_copia_das_chaves"),
    lastEvent("criou_copia_do_banco"),
    lastEvent("conferiu_copia_do_banco"),
    kid ? db.select().from(dataKeys).where(eq(dataKeys.kid, kid)).limit(1) : Promise.resolve([]),
  ]);
  const sameKeys = keysChecked?.details.impressao === keysFingerprint();
  return {
    keys: keysChecked ? (sameKeys ? "conferida" : "desatualizada") : keysMade ? "nao_conferida" : "nenhuma",
    keysCreatedAt: keysMade?.at ?? null,
    keysCheckedAt: keysChecked?.at ?? null,
    dataKeyVerified: Boolean(registered[0]?.backupVerifiedAt),
    databaseCreatedAt: dbMade?.at ?? null,
    databaseRows: typeof dbMade?.details.registros === "number" ? dbMade.details.registros : null,
    databaseCheckedAt: dbChecked?.at ?? null,
    databaseAgeDays: dbMade ? Math.floor((now.getTime() - dbMade.at.getTime()) / 86_400_000) : null,
  };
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
