import "server-only";
import { and, count, desc, eq, gte, sql } from "drizzle-orm";
import { utcDay } from "@/lib/activity";
import { db } from "@/lib/db";
import { apiUsage, cronRuns, emailLog, errorLog, pushSubscriptions } from "@/lib/db/schema";
import { aiConfig, aiDailyNeuronLimit, aiUserDailyNeuronLimit, emailConfig, emailDailyLimit, emailFromVariable, googleConfig, vapidConfig } from "@/lib/env";
import { isEnabled } from "@/lib/flags";
import { PROVIDER_LABEL } from "@/lib/ai/mode";
import { quotaToday } from "@/lib/ai/quota";
import { googleUsage } from "@/lib/google-status";
import { safeErrorMessage } from "@/lib/safe-log";
import { lastPass } from "@/lib/visits";
import type { Quota, QuotaKey } from "./consumption";
import { addUtcDays } from "./metrics";

/* --------------------------------- Banco ---------------------------------- */

export type DbStats = {
  latencyMs: number;
  sizeBytes: number;
  connections: number;
  tables: Array<{ name: string; rows: number; bytes: number }>;
};

export async function dbStats(): Promise<DbStats> {
  const started = Date.now();
  await db.execute(sql`select 1`);
  const latencyMs = Date.now() - started;
  const [size, conns, tables] = await Promise.all([
    db.execute<{ bytes: string }>(sql`select pg_database_size(current_database())::text as bytes`),
    db.execute<{ n: string }>(sql`select count(*)::text as n from pg_stat_activity where datname = current_database()`),
    db.execute<{ name: string; rows: string; bytes: string }>(
      sql`select relname as name, n_live_tup::text as rows, pg_total_relation_size(relid)::text as bytes from pg_stat_user_tables order by pg_total_relation_size(relid) desc limit 12`,
    ),
  ]);
  return {
    latencyMs,
    sizeBytes: Number(size.rows[0]?.bytes ?? 0),
    connections: Number(conns.rows[0]?.n ?? 0),
    tables: tables.rows.map((t) => ({ name: t.name, rows: Number(t.rows), bytes: Number(t.bytes) })),
  };
}

/* ------------------------------ Consumo de APIs ----------------------------- */

export type UsageRow = { service: string; metric: string; today: number; last30: number };

export async function apiUsageSummary(now = new Date()): Promise<UsageRow[]> {
  const today = utcDay(now);
  const since = addUtcDays(today, -29);
  const rows = await db
    .select({ service: apiUsage.service, metric: apiUsage.metric, date: apiUsage.date, value: apiUsage.value })
    .from(apiUsage)
    .where(gte(apiUsage.date, since));
  const map = new Map<string, UsageRow>();
  for (const r of rows) {
    const key = `${r.service}|${r.metric}`;
    const row = map.get(key) ?? { service: r.service, metric: r.metric, today: 0, last30: 0 };
    row.last30 += r.value;
    if (r.date === today) row.today += r.value;
    map.set(key, row);
  }
  return [...map.values()].sort((a, b) => a.service.localeCompare(b.service) || a.metric.localeCompare(b.metric));
}

export async function usageByDay(service: string, metric: string, days = 30, now = new Date()): Promise<Array<{ date: string; value: number }>> {
  const today = utcDay(now);
  const rows = await db
    .select({ date: apiUsage.date, value: apiUsage.value })
    .from(apiUsage)
    .where(and(eq(apiUsage.service, service), eq(apiUsage.metric, metric), gte(apiUsage.date, addUtcDays(today, -days + 1))));
  const byDate = new Map(rows.map((r) => [r.date, r.value]));
  return Array.from({ length: days }, (_, i) => {
    const date = addUtcDays(today, i - days + 1);
    return { date, value: byDate.get(date) ?? 0 };
  });
}

/* ------------------------------- Agendamentos ------------------------------- */

export async function recentCronRuns(limit = 20) {
  return db.select().from(cronRuns).orderBy(desc(cronRuns.startedAt)).limit(limit);
}

export async function lastCronRun(job: string) {
  const [row] = await db.select().from(cronRuns).where(eq(cronRuns.job, job)).orderBy(desc(cronRuns.startedAt)).limit(1);
  return row ?? null;
}

/* ---------------------------------- Erros ----------------------------------- */

export async function recentErrors(limit = 30) {
  return db.select().from(errorLog).orderBy(desc(errorLog.createdAt)).limit(limit);
}

/* ---------------------------- Status dos serviços ---------------------------- */

export type ServiceStatus = { key: string; name: string; state: "ok" | "aviso" | "erro" | "desligado"; detail: string };

export async function servicesStatus(now = new Date()): Promise<ServiceStatus[]> {
  const out: ServiceStatus[] = [];
  const dayAgo = new Date(now.getTime() - 86_400_000);

  // Banco
  try {
    const started = Date.now();
    await db.execute(sql`select 1`);
    const ms = Date.now() - started;
    out.push({ key: "banco", name: "Banco de dados (Neon)", state: ms < 1500 ? "ok" : "aviso", detail: `Respondeu em ${ms} ms.` });
  } catch (error) {
    out.push({ key: "banco", name: "Banco de dados (Neon)", state: "erro", detail: safeErrorMessage(error).slice(0, 120) });
  }

  // Agendador (lembretes a cada 15 min pelo cron-job.org)
  const reminders = await lastCronRun("lembretes");
  if (!reminders) {
    out.push({ key: "agendador", name: "Lembretes (agendador externo)", state: "aviso", detail: "Nenhuma execução registrada ainda." });
  } else {
    const minutesSince = (date: Date) => Math.max(0, Math.round((now.getTime() - date.getTime()) / 60_000));
    const [passed, ran] = [minutesSince((await lastPass(reminders, now))!), minutesSince(reminders.startedAt)];
    const state = reminders.status === "erro" ? "erro" : passed > 35 ? "aviso" : "ok";
    const quiet = passed < ran ? `Última passagem há ${passed} min, sem nada a enviar. ` : "";
    out.push({ key: "agendador", name: "Lembretes (agendador externo)", state, detail: `${quiet}Última visita completa há ${ran} min (${reminders.status}).` });
  }
  const daily = await lastCronRun("diario");
  out.push({
    key: "diario",
    name: "Resumo e limpeza diários (Vercel Cron)",
    state: !daily ? "aviso" : daily.status === "erro" ? "erro" : now.getTime() - daily.startedAt.getTime() > 26 * 3_600_000 ? "aviso" : "ok",
    detail: daily ? `Última execução em ${daily.startedAt.toISOString().slice(0, 16).replace("T", " ")} UTC (${daily.status}).` : "Nenhuma execução registrada ainda.",
  });

  // E-mail
  const mail = emailConfig();
  if (!mail) {
    const hasKey = Boolean(process.env.BREVO_API_KEY?.trim() || process.env.RESEND_API_KEY?.trim());
    out.push({
      key: "email",
      name: "E-mails transacionais",
      state: hasKey ? "aviso" : "desligado",
      detail: hasKey ? "A chave do provedor existe, mas falta o remetente EMAIL_FROM (ou ele está em formato inválido)." : "Sem provedor configurado (BREVO_API_KEY + EMAIL_FROM).",
    });
  } else {
    const rows = await db
      .select({ status: emailLog.status, delivery: emailLog.delivery, n: count() })
      .from(emailLog)
      .where(and(gte(emailLog.createdAt, dayAgo), sql`${emailLog.provider} <> 'teste'`))
      .groupBy(emailLog.status, emailLog.delivery);
    const total = (pick: (r: (typeof rows)[number]) => boolean) => rows.filter(pick).reduce((sum, r) => sum + r.n, 0);
    const sent = total((r) => r.status === "enviado");
    const delivered = total((r) => r.delivery === "entregue");
    const bounced = total((r) => r.delivery === "falhou");
    const failed = total((r) => r.status === "erro");
    const capped = total((r) => r.status === "limite");
    const variable = emailFromVariable() === "EMAIL_FORM" ? " Remetente lido de EMAIL_FORM (renomeie para EMAIL_FROM)." : "";
    out.push({
      key: "email",
      name: `E-mails transacionais (${mail.provider === "brevo" ? "Brevo" : "Resend"})`,
      state: failed + capped + bounced > 0 ? "aviso" : "ok",
      detail: `24 h: ${sent} aceitos (${delivered} entregues, ${bounced} não entregues), ${failed} com erro, ${capped} barrados pelo teto (${emailDailyLimit()}/dia).${variable}`,
    });
  }

  // Notificações
  const [subs] = await db.select({ n: count() }).from(pushSubscriptions);
  out.push(
    vapidConfig()
      ? { key: "push", name: "Notificações push", state: "ok", detail: `${subs?.n ?? 0} aparelhos inscritos.` }
      : { key: "push", name: "Notificações push", state: "desligado", detail: "Sem chaves VAPID." },
  );

  // IA
  const ai = aiConfig();
  if (!ai) {
    out.push({ key: "ia", name: "Assistente com IA", state: "desligado", detail: "Sem chave de IA: o assistente usa o modo básico, por regras." });
  } else {
    const released = await isEnabled("ia_externa");
    const quota = ai.provider === "cloudflare" ? await quotaToday() : null;
    out.push({
      key: "ia",
      name: ai.provider === "cloudflare" ? "IA externa (Cloudflare Workers AI)" : "Assistente com IA",
      state: released ? "ok" : "aviso",
      detail: `Provedor ${PROVIDER_LABEL[ai.provider]}, modelo ${ai.model}. ${released ? "Liberada para maiores de 18 anos que consentiram." : "Liberação para o público desligada: todos usam o modo básico."}${quota ? ` Hoje: ${quota.global.used.toLocaleString("pt-BR")} de ${quota.global.limit.toLocaleString("pt-BR")} neurônios.` : ""}`,
    });
  }

  // Google
  if (!googleConfig()) {
    out.push({ key: "google", name: "Google (login e Agenda)", state: "desligado", detail: "Sem GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET." });
  } else {
    const usage = await googleUsage();
    const withError = usage.agenda.errors.reduce((sum, e) => sum + e.n, 0);
    out.push({
      key: "google",
      name: "Google (login e Agenda)",
      state: withError > 0 ? "aviso" : "ok",
      detail: `${usage.login.linkedAccounts} ${usage.login.linkedAccounts === 1 ? "conta entra" : "contas entram"} com o Google; ${usage.agenda.connected} com a Agenda conectada${withError > 0 ? ` (${withError} com erro: ${usage.agenda.errors[0]!.message})` : ""}; ${usage.agenda.syncedEvents} compromissos enviados ao Google.`,
    });
  }
  return out;
}

/* ----------------------------- Custos estimados ----------------------------- */

export type CostLine = { service: string; plan: string; usage: string; limit: string; share: number | null; monthly: string; note?: string };

/**
 * Estimativa de custos operacionais: o app foi pensado para caber nos planos gratuitos. As cotas que podem
 * acabar vêm de admin/consumption.ts e têm um cartão próprio no painel.
 * Limites de referência de janeiro de 2027; confirme sempre no site de cada provedor.
 */
export async function costEstimate(list: Quota[], now = new Date()): Promise<CostLine[]> {
  const today = utcDay(now);
  const monthStart = `${today.slice(0, 8)}01`;
  const [usage, [emailsToday], cronMonth] = await Promise.all([
    db
      .select({ service: apiUsage.service, metric: apiUsage.metric, value: sql<number>`sum(${apiUsage.value})::int` })
      .from(apiUsage)
      .where(gte(apiUsage.date, monthStart))
      .groupBy(apiUsage.service, apiUsage.metric),
    db
      .select({ n: count() })
      .from(emailLog)
      .where(and(gte(emailLog.createdAt, new Date(`${today}T00:00:00Z`)), eq(emailLog.status, "enviado"))),
    db.select({ n: count() }).from(cronRuns).where(gte(cronRuns.startedAt, new Date(`${monthStart}T00:00:00Z`))),
  ]);
  const used = (service: string, metric: string) => usage.find((u) => u.service === service && u.metric === metric)?.value ?? 0;
  const mail = emailConfig();
  const quota = (key: QuotaKey) => list.find((q) => q.key === key)!;
  const part = (key: QuotaKey, of: "used" | "limit") => {
    const q = quota(key);
    return `${q[of].toLocaleString("pt-BR", { maximumFractionDigits: q[of] < 10 ? 1 : 0 })} ${q.unit || q.label.toLowerCase()}`;
  };
  const worst = (...keys: QuotaKey[]) => Math.max(...keys.map((key) => quota(key).share));
  return [
    {
      service: "Vercel (hospedagem)",
      plan: "Hobby (gratuito)",
      usage: `${part("chamadas", "used")} e ${part("processador", "used")} de processador em 30 dias`,
      limit: `${part("chamadas", "limit")} e ${part("processador", "limit")} a cada 30 dias`,
      share: worst("chamadas", "processador", "memoria"),
      monthly: "R$ 0",
      note: "Só este app, contado por ele mesmo. A cota é da conta inteira; o total exato está no painel da Vercel → Usage.",
    },
    {
      service: "Neon (banco de dados)",
      plan: "Free",
      usage: `${part("banco_espaco", "used")} guardados · ${part("banco_horas", "used")} e ${part("banco_transferencia", "used")} enviados no mês`,
      limit: `${part("banco_espaco", "limit")} guardados, ${part("banco_horas", "limit")} e ${part("banco_transferencia", "limit")} por mês`,
      share: worst("banco_espaco", "banco_horas", "banco_transferencia"),
      monthly: "R$ 0",
      note: "Horas e dados enviados são contados pelo app e ficam um pouco abaixo do real. O valor exato está no painel da Neon.",
    },
    {
      service: mail ? `E-mails (${mail.provider === "brevo" ? "Brevo" : "Resend"})` : "E-mails",
      plan: mail ? "Plano gratuito" : "Não configurado",
      usage: `${emailsToday?.n ?? 0} enviados hoje`,
      limit: mail?.provider === "resend" ? "100 por dia" : "300 por dia",
      share: mail ? (emailsToday?.n ?? 0) / (mail.provider === "resend" ? 100 : 300) : null,
      monthly: "R$ 0",
    },
    aiConfig()?.provider === "cloudflare"
      ? {
          service: "IA externa (Cloudflare Workers AI)",
          plan: "Cota gratuita: 10.000 neurônios por dia",
          usage: `${used("ia", "neuronios").toLocaleString("pt-BR")} neurônios no mês · ${used("ia", "requisicoes")} conversas`,
          limit: `Teto do app: ${aiDailyNeuronLimit().toLocaleString("pt-BR")} por dia (${aiUserDailyNeuronLimit().toLocaleString("pt-BR")} por pessoa)`,
          share: null,
          monthly: "R$ 0 (o teto fica abaixo da cota gratuita)",
          note: "O app recusa modelos que exigem plano pago e para de usar a IA ao atingir o teto do dia.",
        }
      : {
          service: "IA (assistente e receitas)",
          plan: aiConfig() ? "Conforme a chave configurada" : "Não configurada",
          usage: `${used("ia", "requisicoes")} requisições no mês`,
          limit: "Limites do plano gratuito do provedor",
          share: null,
          monthly: "R$ 0 no plano gratuito",
        },
    {
      service: "cron-job.org (agendador)",
      plan: "Gratuito",
      usage: `${cronMonth[0]?.n ?? 0} execuções registradas no mês`,
      limit: "Sem custo",
      share: null,
      monthly: "R$ 0",
    },
    { service: "Notificações push (Web Push)", plan: "Gratuito", usage: `${used("push", "enviadas")} enviadas no mês`, limit: "Sem custo", share: null, monthly: "R$ 0" },
  ];
}

/* ------------------------- Central de notificações ------------------------- */

export type NotificationStat = { category: string; total: number; pushed: number; read: number };

/** Avisos dos últimos dias por categoria (contas reais): quantos saíram, chegaram ao celular e foram lidos. */
export async function notificationStats(days = 7, now = new Date()): Promise<NotificationStat[]> {
  const result = await db.execute<{ category: string; total: number; pushed: number; read: number }>(sql`
    select n.category,
      count(*)::int as total,
      count(*) filter (where n.pushed_at is not null)::int as pushed,
      count(*) filter (where n.read_at is not null)::int as read
    from notifications n
    join users u on u.id = n.user_id and u.is_test = false
    where n.created_at >= ${new Date(now.getTime() - days * 86_400_000).toISOString()}::timestamptz
    group by n.category
    order by total desc
  `);
  return result.rows.map((r) => ({ category: r.category, total: Number(r.total), pushed: Number(r.pushed), read: Number(r.read) }));
}
