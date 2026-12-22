import "server-only";
import { and, count, desc, eq, gte, isNotNull, isNull, sql } from "drizzle-orm";
import { copiesStatus, DATABASE_COPY_MAX_AGE_DAYS, type CopiesStatus } from "@/lib/admin/backups";
import { lastCronRun, NEON_FREE_STORAGE_BYTES } from "@/lib/admin/system";
import { currentKeyId } from "@/lib/data-crypto";
import { db } from "@/lib/db";
import { apiUsage, emailLog, errorLog, incidents, users } from "@/lib/db/schema";
import { cronSecret, emailConfig } from "@/lib/env";
import { notify } from "@/lib/notifications";

/**
 * Monitoramento de incidentes: a cada execução dos agendadores, confere sinais simples de
 * problema (erros do servidor, agendador parado, falhas de notificação, armazenamento perto do
 * limite gratuito, falhas de e-mail e cópias de segurança atrasadas). Cada tipo tem no máximo um incidente aberto; ele fecha
 * sozinho quando o sinal volta ao normal. Ao abrir, avisa os administradores.
 */

export type IncidentKind = "erros" | "agendador" | "push" | "armazenamento" | "email" | "copias";
export type Finding = { kind: IncidentKind; severity: "aviso" | "grave"; title: string; detail: string };

export const INCIDENT_LABEL: Record<IncidentKind, string> = {
  erros: "Erros do servidor",
  agendador: "Agendador de lembretes",
  push: "Entrega de notificações",
  armazenamento: "Armazenamento do banco",
  email: "Envio de e-mails",
  copias: "Cópias de segurança",
};

/** Regras de decisão (puras, para testar sem banco). */
export function evaluateSignals(s: {
  errorsLastHour: number;
  reminderRunMinutesAgo: number | null;
  reminderLastStatus: string | null;
  schedulerExpected: boolean;
  pushSent24h: number;
  pushFailed24h: number;
  dbBytes: number;
  emailConfigured: boolean;
  emailErrors24h: number;
  /** null: ainda não dá para criar cópias (falta a chave de dados no servidor). */
  copies: Pick<CopiesStatus, "keys" | "databaseAgeDays"> | null;
}): Finding[] {
  const out: Finding[] = [];
  if (s.errorsLastHour >= 10) {
    out.push({ kind: "erros", severity: s.errorsLastHour >= 50 ? "grave" : "aviso", title: "Muitos erros no servidor", detail: `${s.errorsLastHour} erros na última hora.` });
  }
  if (s.schedulerExpected && s.reminderRunMinutesAgo !== null && (s.reminderRunMinutesAgo > 40 || s.reminderLastStatus === "erro")) {
    out.push({
      kind: "agendador",
      severity: s.reminderRunMinutesAgo > 120 ? "grave" : "aviso",
      title: "Lembretes atrasados",
      detail: s.reminderLastStatus === "erro" ? "A última execução dos lembretes falhou." : `A última execução dos lembretes foi há ${s.reminderRunMinutesAgo} minutos (o esperado é a cada 15).`,
    });
  }
  if (s.pushFailed24h >= 10 && s.pushFailed24h > s.pushSent24h) {
    out.push({ kind: "push", severity: "aviso", title: "Notificações falhando", detail: `${s.pushFailed24h} falhas e ${s.pushSent24h} entregas nas últimas 24 h.` });
  }
  const ratio = s.dbBytes / NEON_FREE_STORAGE_BYTES;
  if (ratio >= 0.8) {
    out.push({ kind: "armazenamento", severity: ratio >= 0.95 ? "grave" : "aviso", title: "Banco perto do limite gratuito", detail: `${Math.round(ratio * 100)}% dos 512 MB do plano gratuito da Neon.` });
  }
  if (s.emailConfigured && s.emailErrors24h >= 5) {
    out.push({ kind: "email", severity: "aviso", title: "E-mails falhando", detail: `${s.emailErrors24h} e-mails com erro ou não entregues nas últimas 24 h (veja Sistema → E-mails).` });
  }
  if (s.copies) {
    const missing = [
      s.copies.keys === "conferida" ? null : s.copies.keys === "desatualizada" ? "As chaves do servidor mudaram depois da última cópia conferida." : "Falta uma cópia conferida das chaves do servidor.",
      s.copies.databaseAgeDays === null
        ? "Ainda não há cópia do banco guardada fora da Neon."
        : s.copies.databaseAgeDays > DATABASE_COPY_MAX_AGE_DAYS
          ? `A última cópia do banco foi há ${s.copies.databaseAgeDays} dias.`
          : null,
    ].filter(Boolean);
    if (missing.length > 0) out.push({ kind: "copias", severity: "aviso", title: "Cópias de segurança pendentes", detail: `${missing.join(" ")} Resolva em Administração › Cópias.` });
  }
  return out;
}

async function readSignals(now: Date) {
  const hourAgo = new Date(now.getTime() - 3_600_000);
  const dayAgo = new Date(now.getTime() - 86_400_000);
  const today = now.toISOString().slice(0, 10);
  const yesterday = new Date(now.getTime() - 86_400_000).toISOString().slice(0, 10);
  const [errors, run, pushRows, size, mail, copies] = await Promise.all([
    db.select({ n: count() }).from(errorLog).where(gte(errorLog.createdAt, hourAgo)),
    lastCronRun("lembretes"),
    db
      .select({ metric: apiUsage.metric, total: sql<number>`sum(${apiUsage.value})::int` })
      .from(apiUsage)
      .where(and(eq(apiUsage.service, "push"), gte(apiUsage.date, yesterday), sql`${apiUsage.date} <= ${today}`))
      .groupBy(apiUsage.metric),
    db.execute<{ bytes: string }>(sql`select pg_database_size(current_database())::text as bytes`),
    db
      .select({ n: count() })
      .from(emailLog)
      .where(and(gte(emailLog.createdAt, dayAgo), sql`${emailLog.provider} <> 'teste'`, sql`(${emailLog.status} in ('erro', 'limite') or ${emailLog.delivery} = 'falhou')`)),
    currentKeyId() ? copiesStatus(now) : null,
  ]);
  const push = Object.fromEntries(pushRows.map((r) => [r.metric, Number(r.total)])) as Record<string, number>;
  return {
    errorsLastHour: errors[0]?.n ?? 0,
    reminderRunMinutesAgo: run ? Math.round((now.getTime() - run.startedAt.getTime()) / 60_000) : null,
    reminderLastStatus: run?.status ?? null,
    schedulerExpected: Boolean(cronSecret()),
    pushSent24h: push.enviadas ?? 0,
    pushFailed24h: push.falhas ?? 0,
    dbBytes: Number(size.rows[0]?.bytes ?? 0),
    emailConfigured: emailConfig() !== null,
    emailErrors24h: mail[0]?.n ?? 0,
    copies,
  };
}

/** Abre, atualiza e resolve incidentes; avisa os administradores quando um novo abre. */
export async function checkIncidents(now = new Date()): Promise<{ opened: number; resolved: number }> {
  const findings = evaluateSignals(await readSignals(now));
  const open = await db.select().from(incidents).where(isNull(incidents.resolvedAt));
  let opened = 0;
  let resolved = 0;
  for (const f of findings) {
    const current = open.find((i) => i.kind === f.kind);
    if (current) {
      await db.update(incidents).set({ lastSeenAt: now, detail: f.detail, severity: f.severity, title: f.title }).where(eq(incidents.id, current.id));
      continue;
    }
    const [row] = await db.insert(incidents).values({ kind: f.kind, severity: f.severity, title: f.title, detail: f.detail, openedAt: now, lastSeenAt: now }).returning({ id: incidents.id });
    opened++;
    const admins = await db.select({ id: users.id }).from(users).where(and(eq(users.role, "admin"), isNull(users.suspendedAt)));
    for (const a of admins) {
      await notify(a.id, { category: "sistema", title: `Incidente: ${f.title}`, body: f.detail, url: "/admin/sistema#incidentes", tag: `incidente-${f.kind}`, dedupeKey: `incidente:${row!.id}` }, { push: true, now }).catch(() => undefined);
    }
  }
  for (const i of open) {
    if (findings.some((f) => f.kind === i.kind)) continue;
    await db.update(incidents).set({ resolvedAt: now }).where(eq(incidents.id, i.id));
    resolved++;
  }
  return { opened, resolved };
}

export async function openIncidents() {
  return db.select().from(incidents).where(isNull(incidents.resolvedAt)).orderBy(desc(incidents.openedAt));
}

export async function resolvedIncidents(limit = 10) {
  return db.select().from(incidents).where(isNotNull(incidents.resolvedAt)).orderBy(desc(incidents.openedAt)).limit(limit);
}
