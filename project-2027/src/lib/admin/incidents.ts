import "server-only";
import { and, count, desc, eq, gte, isNotNull, isNull, sql } from "drizzle-orm";
import { copiesStatus, type CopiesStatus } from "@/lib/admin/backups";
import { REFUSED_ACCESS } from "@/lib/admin/audit";
import { computeUsage, type ComputeUsage } from "@/lib/admin/compute";
import { lastCronRun } from "@/lib/admin/system";
import { currentKeyId } from "@/lib/data-crypto";
import { db } from "@/lib/db";
import { adminAuditLog, apiUsage, emailLog, errorLog, incidents, users } from "@/lib/db/schema";
import { cronSecret, databaseStorageBytes, emailConfig } from "@/lib/env";
import { setStorageBrake, storageBrake } from "@/lib/flags";
import { notify } from "@/lib/notifications";
import { lastPass } from "@/lib/visits";

/**
 * Monitoramento de incidentes: a cada execução dos agendadores, confere sinais simples de
 * problema (erros do servidor, agendador parado, falhas de notificação, banco perto dos limites do
 * plano, falhas de e-mail, cópias de segurança atrasadas e tentativas de entrar no painel). Cada tipo tem
 * no máximo um incidente aberto; ele fecha sozinho quando o sinal volta ao normal. Ao abrir, avisa os
 * administradores.
 */

export type IncidentKind = "erros" | "agendador" | "push" | "armazenamento" | "processamento" | "email" | "copias" | "painel";
export type Finding = { kind: IncidentKind; severity: "aviso" | "grave"; title: string; detail: string };

export const INCIDENT_LABEL: Record<IncidentKind, string> = {
  erros: "Erros do servidor",
  agendador: "Agendador de lembretes",
  push: "Entrega de notificações",
  armazenamento: "Armazenamento do banco",
  processamento: "Horas de uso do banco",
  email: "Envio de e-mails",
  copias: "Cópias de segurança",
  painel: "Acesso ao painel",
};

/** Freio de espaço: liga com 90% do banco usado e só solta abaixo de 85%, para não ficar ligando e desligando. */
export function brakeFor(usedShare: number, on: boolean): boolean {
  return usedShare >= (on ? 0.85 : 0.9);
}

/** Regras de decisão (puras, para testar sem banco). */
export function evaluateSignals(s: {
  errorsLastHour: number;
  /** Minutos desde a última passagem do agendador, contando as que não precisaram do banco. */
  reminderRunMinutesAgo: number | null;
  reminderLastStatus: string | null;
  schedulerExpected: boolean;
  pushSent24h: number;
  pushFailed24h: number;
  dbBytes: number;
  storageBrake: boolean;
  compute: ComputeUsage;
  emailConfigured: boolean;
  emailErrors24h: number;
  /** null: ainda não dá para criar cópias (falta a chave de dados no servidor). */
  copies: Pick<CopiesStatus, "keys" | "database" | "databaseAgeDays"> | null;
  /** Contas sem permissão que tentaram abrir o painel (cada conta conta uma vez por hora). */
  adminRefused24h: number;
  /** Verificações de identidade de administradores que falharam. */
  adminFailed24h: number;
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
      detail: s.reminderLastStatus === "erro" ? "A última execução dos lembretes falhou." : `O agendador dos lembretes passou pela última vez há ${s.reminderRunMinutesAgo} minutos (o esperado é a cada 15).`,
    });
  }
  if (s.pushFailed24h >= 10 && s.pushFailed24h > s.pushSent24h) {
    out.push({ kind: "push", severity: "aviso", title: "Notificações falhando", detail: `${s.pushFailed24h} falhas e ${s.pushSent24h} entregas nas últimas 24 h.` });
  }
  const storage = databaseStorageBytes();
  const ratio = s.dbBytes / storage;
  if (ratio >= 0.8) {
    const brake = s.storageBrake ? " Até baixar de 85%, contas novas ficam pausadas e cada conta pode fazer menos alterações por dia." : "";
    out.push({
      kind: "armazenamento",
      severity: ratio >= 0.95 ? "grave" : "aviso",
      title: "Banco perto do limite de espaço",
      detail: `${Math.round(ratio * 100)}% dos ${Math.round(storage / 1024 / 1024)} MB do plano da Neon.${brake}`,
    });
  }
  if (s.compute.share >= 0.8 || s.compute.projected >= 1) {
    const pace = s.compute.projected >= 1 ? " No ritmo atual, elas acabam antes do fim do mês." : "";
    out.push({
      kind: "processamento",
      severity: s.compute.share >= 0.95 ? "grave" : "aviso",
      title: "Banco perto do limite de horas do mês",
      detail: `Cerca de ${Math.round(s.compute.hours)} das ${s.compute.limit} horas de processamento do plano da Neon já foram usadas.${pace} Sem elas, o app para até o mês virar.`,
    });
  }
  if (s.emailConfigured && s.emailErrors24h >= 5) {
    out.push({ kind: "email", severity: "aviso", title: "E-mails falhando", detail: `${s.emailErrors24h} e-mails com erro, barrados pelo limite do dia ou não entregues nas últimas 24 h (veja Sistema → E-mails).` });
  }
  if (s.copies) {
    const missing = [
      s.copies.keys === "conferida" ? null : s.copies.keys === "desatualizada" ? "As chaves do servidor mudaram depois da última cópia conferida." : "Falta uma cópia conferida das chaves do servidor.",
      s.copies.database === "nenhuma"
        ? "Ainda não há cópia do banco guardada fora da Neon."
        : s.copies.database === "atrasada"
          ? `A última cópia do banco foi há ${s.copies.databaseAgeDays} dias.`
          : s.copies.database === "nao_conferida"
            ? "A cópia do banco mais recente ainda não foi conferida."
            : null,
    ].filter(Boolean);
    if (missing.length > 0) out.push({ kind: "copias", severity: "aviso", title: "Cópias de segurança pendentes", detail: `${missing.join(" ")} Resolva em Administração › Cópias.` });
  }
  if (s.adminRefused24h >= 3 || s.adminFailed24h >= 5) {
    out.push({
      kind: "painel",
      severity: s.adminRefused24h >= 10 || s.adminFailed24h >= 15 ? "grave" : "aviso",
      title: "Tentativas de entrar no painel",
      detail: `Nas últimas 24 h, todas recusadas: ${s.adminRefused24h} de contas sem permissão e ${s.adminFailed24h} em que a verificação de identidade falhou. Veja em Administração › Auditoria.`,
    });
  }
  return out;
}

async function readSignals(now: Date) {
  const hourAgo = new Date(now.getTime() - 3_600_000);
  const dayAgo = new Date(now.getTime() - 86_400_000);
  const today = now.toISOString().slice(0, 10);
  const yesterday = new Date(now.getTime() - 86_400_000).toISOString().slice(0, 10);
  const [errors, run, pushRows, size, mail, copies, admin, compute, brake] = await Promise.all([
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
    db
      .select({
        // O layout e a página conferem a permissão ao mesmo tempo: a mesma tentativa pode ter dois registros.
        refused: sql<number>`(count(distinct (${adminAuditLog.targetUserId}, date_trunc('hour', ${adminAuditLog.createdAt}))) filter (where ${adminAuditLog.action} = ${REFUSED_ACCESS}))::int`,
        failed: sql<number>`(count(*) filter (where ${adminAuditLog.action} = 'falhou_verificacao'))::int`,
      })
      .from(adminAuditLog)
      .where(gte(adminAuditLog.createdAt, dayAgo)),
    computeUsage(now),
    storageBrake(),
  ]);
  const pass = await lastPass(run, now);
  const dbBytes = Number(size.rows[0]?.bytes ?? 0);
  const push = Object.fromEntries(pushRows.map((r) => [r.metric, Number(r.total)])) as Record<string, number>;
  return {
    errorsLastHour: errors[0]?.n ?? 0,
    reminderRunMinutesAgo: pass ? Math.round((now.getTime() - pass.getTime()) / 60_000) : null,
    reminderLastStatus: run?.status ?? null,
    schedulerExpected: Boolean(cronSecret()),
    pushSent24h: push.enviadas ?? 0,
    pushFailed24h: push.falhas ?? 0,
    dbBytes,
    storageBrake: brakeFor(dbBytes / databaseStorageBytes(), brake),
    compute,
    emailConfigured: emailConfig() !== null,
    emailErrors24h: mail[0]?.n ?? 0,
    copies,
    adminRefused24h: admin[0]?.refused ?? 0,
    adminFailed24h: admin[0]?.failed ?? 0,
  };
}

/** Abre, atualiza e resolve incidentes; avisa os administradores quando um novo abre. */
export async function checkIncidents(now = new Date()): Promise<{ opened: number; resolved: number }> {
  const signals = await readSignals(now);
  await setStorageBrake(signals.storageBrake);
  const findings = evaluateSignals(signals);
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
