import "server-only";
import { and, count, desc, eq, gte, isNotNull, isNull, sql } from "drizzle-orm";
import { copiesStatus, type CopiesStatus } from "@/lib/admin/backups";
import { REFUSED_ACCESS } from "@/lib/admin/audit";
import { brakeFor, economyFor, quotas, type Quota, type QuotaKey } from "@/lib/admin/consumption";
import { lastCronRun } from "@/lib/admin/system";
import { currentKeyId } from "@/lib/data-crypto";
import { db } from "@/lib/db";
import { SPACE_WARNING } from "@/lib/db/size";
import { adminAuditLog, apiUsage, emailLog, errorLog, incidents, users } from "@/lib/db/schema";
import { formatDayMonth } from "@/lib/dates";
import type { EconomyLevel } from "@/lib/economy";
import { cronSecret, emailConfig } from "@/lib/env";
import { economyLevel, growthBrake, setEconomyLevel, setGrowthBrake } from "@/lib/flags";
import { NOTIFICATION_RETENTION_DAYS, notify, ROUTINE_RETENTION_DAYS } from "@/lib/notifications";
import { lastPass } from "@/lib/visits";

/**
 * Monitoramento de incidentes: a cada execução dos agendadores, confere sinais simples de
 * problema (erros do servidor, agendador parado, falhas de notificação, cotas perto do fim, falhas de
 * e-mail, cópias de segurança atrasadas e tentativas de entrar no painel). Cada tipo tem no máximo um
 * incidente aberto; ele fecha sozinho quando o sinal volta ao normal. Ao abrir, e ao ficar grave, avisa
 * os administradores. Aqui também mudam sozinhos o nível de economia e o freio (ver consumption.ts).
 */

export type IncidentKind = "erros" | "agendador" | "push" | "hospedagem" | "armazenamento" | "processamento" | "transferencia" | "emails_do_dia" | "ia_do_dia" | "email" | "copias" | "painel";
export type Finding = { kind: IncidentKind; severity: "aviso" | "grave"; title: string; detail: string };

export const INCIDENT_LABEL: Record<IncidentKind, string> = {
  erros: "Erros do servidor",
  agendador: "Agendador de lembretes",
  push: "Entrega de notificações",
  hospedagem: "Consumo da hospedagem",
  armazenamento: "Armazenamento do banco",
  processamento: "Horas de uso do banco",
  transferencia: "Dados enviados pelo banco",
  emails_do_dia: "E-mails do dia",
  ia_do_dia: "IA do dia",
  email: "Envio de e-mails",
  copias: "Cópias de segurança",
  painel: "Acesso ao painel",
};

const number = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: n < 10 ? 1 : 0 });
const withUnit = (n: number, unit: string) => `${number(n)}${unit ? ` ${unit}` : ""}`;

const HOSTING_END = "Se acabar, a Vercel tira o app do ar, e pode levar até 30 dias para voltar.";
const DATABASE_END = "Se acabar, a Neon desliga o banco e o app para até o mês virar.";

/** Cada cota: em que incidente ela entra, a partir de quanto avisa e o que acontece se acabar. */
const QUOTA_ALERT: Record<QuotaKey, { kind: IncidentKind; title: string; from: number; grave: number; end: string }> = {
  chamadas: { kind: "hospedagem", title: "Hospedagem perto do limite de chamadas", from: 0.8, grave: 0.95, end: HOSTING_END },
  processador: { kind: "hospedagem", title: "Hospedagem perto do limite de processador", from: 0.8, grave: 0.95, end: HOSTING_END },
  memoria: { kind: "hospedagem", title: "Hospedagem perto do limite de memória", from: 0.8, grave: 0.95, end: HOSTING_END },
  banco_horas: { kind: "processamento", title: "Banco perto do limite de horas do mês", from: 0.8, grave: 0.95, end: DATABASE_END },
  banco_transferencia: { kind: "transferencia", title: "Banco perto do limite de dados enviados", from: 0.8, grave: 0.95, end: DATABASE_END },
  banco_espaco: { kind: "armazenamento", title: "Banco perto do limite de espaço", from: SPACE_WARNING, grave: 0.95, end: `Cheio, o banco deixa de aceitar registros novos. Para poupar, os lembretes de rotina já ficam ${ROUTINE_RETENTION_DAYS} dias na central, e não ${NOTIFICATION_RETENTION_DAYS}.` },
  emails: { kind: "emails_do_dia", title: "E-mails do dia perto do limite", from: 0.8, grave: 1, end: "Se acabar, ninguém recebe código de acesso até 21h (Brasília)." },
  ia: { kind: "ia_do_dia", title: "A IA de hoje acabou", from: 1, grave: Infinity, end: "Até 21h (Brasília), o assistente responde no modo básico." },
};
const SOON_MS = 3 * 86_400_000;

/** O aviso de uma cota, ou nada se ela está longe do fim. */
function quotaFinding(q: Quota, s: { economy: EconomyLevel; brake: boolean }, now: Date): Finding | null {
  const alert = QUOTA_ALERT[q.key];
  if (q.share < alert.from && !(q.projected >= 1 && q.endsAt)) return null;
  const period = { "30 dias": "nos últimos 30 dias", mês: "neste mês", dia: "hoje", total: "do plano" }[q.period];
  const ends = q.endsAt && q.endsAt > now ? ` No ritmo atual, acaba por volta de ${formatDayMonth(q.endsAt.toISOString().slice(0, 10))}.` : "";
  const eased = alert.kind === "hospedagem" || q.key === "banco_transferencia";
  const economy = eased && s.economy !== "normal" ? " Para poupar, o app já deixa menos telas prontas antes do toque." : "";
  const brake = s.brake && brakeFor([q], true) ? " Contas novas estão pausadas, e cada conta pode fazer menos alterações por dia." : "";
  return {
    kind: alert.kind,
    severity: q.share >= alert.grave || (q.endsAt !== null && q.endsAt.getTime() - now.getTime() < SOON_MS && alert.grave < Infinity) ? "grave" : "aviso",
    title: alert.title,
    detail: `${withUnit(q.used, q.unit)} de ${withUnit(q.limit, q.unit)} ${period} (${Math.round(q.share * 100)}%).${ends} ${alert.end}${economy}${brake}`,
  };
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
  quotas: Quota[];
  economy: EconomyLevel;
  brake: boolean;
  emailConfigured: boolean;
  emailErrors24h: number;
  /** null: ainda não dá para criar cópias (falta a chave de dados no servidor). */
  copies: Pick<CopiesStatus, "keys" | "database" | "databaseAgeDays"> | null;
  /** Contas sem permissão que tentaram abrir o painel (cada conta conta uma vez por hora). */
  adminRefused24h: number;
  /** Verificações de identidade de administradores que falharam. */
  adminFailed24h: number;
}, now = new Date()): Finding[] {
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
  // Da hospedagem, só a cota mais perto do fim: as três param o app do mesmo jeito.
  const worst = new Map<IncidentKind, { finding: Finding; weight: number }>();
  for (const q of s.quotas) {
    const finding = quotaFinding(q, s, now);
    const weight = Math.max(q.projected, q.share);
    if (finding && weight > (worst.get(finding.kind)?.weight ?? 0)) worst.set(finding.kind, { finding, weight });
  }
  out.push(...[...worst.values()].map((w) => w.finding));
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
  const [errors, run, pushRows, mail, copies, admin, usage, level, brake] = await Promise.all([
    db.select({ n: count() }).from(errorLog).where(gte(errorLog.createdAt, hourAgo)),
    lastCronRun("lembretes"),
    db
      .select({ metric: apiUsage.metric, total: sql<number>`sum(${apiUsage.value})::int` })
      .from(apiUsage)
      .where(and(eq(apiUsage.service, "push"), gte(apiUsage.date, yesterday), sql`${apiUsage.date} <= ${today}`))
      .groupBy(apiUsage.metric),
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
    quotas(now),
    economyLevel(),
    growthBrake(),
  ]);
  const pass = await lastPass(run, now);
  const push = Object.fromEntries(pushRows.map((r) => [r.metric, Number(r.total)])) as Record<string, number>;
  return {
    errorsLastHour: errors[0]?.n ?? 0,
    reminderRunMinutesAgo: pass ? Math.round((now.getTime() - pass.getTime()) / 60_000) : null,
    reminderLastStatus: run?.status ?? null,
    schedulerExpected: Boolean(cronSecret()),
    pushSent24h: push.enviadas ?? 0,
    pushFailed24h: push.falhas ?? 0,
    quotas: usage,
    economy: economyFor(usage, level),
    brake: brakeFor(usage, brake),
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
  await setEconomyLevel(signals.economy);
  await setGrowthBrake(signals.brake);
  const findings = evaluateSignals(signals, now);
  const open = await db.select().from(incidents).where(isNull(incidents.resolvedAt));
  let opened = 0;
  let resolved = 0;
  for (const f of findings) {
    const current = open.find((i) => i.kind === f.kind);
    const seen = { severity: f.severity, title: f.title, detail: f.detail, lastSeenAt: now };
    if (current) await db.update(incidents).set(seen).where(eq(incidents.id, current.id));
    const worse = current !== undefined && f.severity === "grave" && current.severity !== "grave";
    if (current && !worse) continue;
    const id = current?.id ?? (await db.insert(incidents).values({ kind: f.kind, openedAt: now, ...seen }).returning({ id: incidents.id }))[0]!.id;
    if (!current) opened++;
    const admins = await db.select({ id: users.id }).from(users).where(and(eq(users.role, "admin"), isNull(users.suspendedAt)));
    for (const a of admins) {
      await notify(a.id, { category: "sistema", title: `${worse ? "Ficou grave" : "Incidente"}: ${f.title}`, body: f.detail, url: "/admin/sistema#incidentes", tag: `incidente-${f.kind}`, dedupeKey: `incidente:${id}${worse ? ":grave" : ""}` }, { push: true, now }).catch(() => undefined);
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
