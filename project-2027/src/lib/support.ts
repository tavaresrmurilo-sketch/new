import "server-only";
import { and, asc, count, desc, eq, gte, inArray, sql } from "drizzle-orm";
import { oneAtATime } from "@/lib/auth/rate-limit";
import { openRow, openRows, sealFor } from "@/lib/data-crypto";
import { db } from "@/lib/db";
import {
  appRatings,
  foodEntries,
  hydrationLogs,
  meals,
  profiles,
  pushSubscriptions,
  supportMessages,
  supportTickets,
  users,
  wellnessCheckins,
  workoutPlans,
  workoutSessions,
} from "@/lib/db/schema";
import { notify, pushAllowed } from "@/lib/notifications";
import { SUPPORT_LIMITS, type SupportArea, type SupportKind, type SupportStatus } from "@/lib/support-options";
import { safeErrorMessage } from "@/lib/safe-log";

/**
 * Central de suporte: solicitações com acompanhamento (a pessoa e a equipe conversam na mesma
 * solicitação), avaliação voluntária do app e o roteiro de primeiros passos. Toda leitura e
 * escrita da pessoa é filtrada pela conta dela; a equipe usa as funções "admin…" (só no painel).
 * Assunto e mensagens ficam lacrados para a pessoa que abriu a solicitação (lib/data-crypto).
 */

type Result<T = undefined> = { ok: true; data: T } | { ok: false; error: string };
const ok = <T>(data: T): Result<T> => ({ ok: true, data });
const no = (error: string): { ok: false; error: string } => ({ ok: false, error });

const DAY_MS = 86_400_000;

export type TicketInput = { kind: SupportKind; subject: string; body: string; area: SupportArea | null; device: string | null; appVersion: string | null };

export async function createTicket(userId: string, input: TicketInput, now = new Date()): Promise<Result<{ id: string }>> {
  const seal = sealFor(userId);
  const id = await oneAtATime([`suporte:${userId}`], async (tx) => {
    const [recent] = await tx
      .select({ n: count() })
      .from(supportTickets)
      .where(and(eq(supportTickets.userId, userId), gte(supportTickets.createdAt, new Date(now.getTime() - DAY_MS))));
    if ((recent?.n ?? 0) >= SUPPORT_LIMITS.ticketsPerDay) return null;
    const [ticket] = await tx
      .insert(supportTickets)
      .values({ userId, kind: input.kind, subject: seal(input.subject), area: input.area, device: input.device, appVersion: input.appVersion, createdAt: now, updatedAt: now })
      .returning({ id: supportTickets.id });
    await tx.insert(supportMessages).values({ ticketId: ticket!.id, author: "pessoa", body: seal(input.body), createdAt: now });
    return ticket!.id;
  });
  if (!id) return no(`Você já abriu ${SUPPORT_LIMITS.ticketsPerDay} solicitações nas últimas 24 horas. Escreva numa delas ou tente amanhã.`);
  return ok({ id });
}

export type TicketSummary = {
  id: string;
  kind: SupportKind;
  subject: string;
  status: SupportStatus;
  area: string | null;
  createdAt: Date;
  updatedAt: Date;
  messages: number;
};

const summaryColumns = {
  id: supportTickets.id,
  kind: supportTickets.kind,
  subject: supportTickets.subject,
  status: supportTickets.status,
  area: supportTickets.area,
  createdAt: supportTickets.createdAt,
  updatedAt: supportTickets.updatedAt,
  // Nome da tabela escrito por extenso: dentro da subconsulta, uma coluna sem tabela seria a da própria subconsulta.
  messages: sql<number>`(select count(*)::int from support_messages m where m.ticket_id = "support_tickets"."id")`,
};

export async function listTickets(userId: string): Promise<TicketSummary[]> {
  const rows = await db.select(summaryColumns).from(supportTickets).where(eq(supportTickets.userId, userId)).orderBy(desc(supportTickets.updatedAt)).limit(100);
  return openRows(userId, rows) as TicketSummary[];
}

export type TicketMessage = { id: string; author: "pessoa" | "equipe"; body: string; createdAt: Date };
export type TicketDetail = TicketSummary & { device: string | null; appVersion: string | null; resolvedAt: Date | null; messageList: TicketMessage[] };

/** `ownerId` é quem abriu a solicitação: só com ele as mensagens abrem. */
async function messagesOf(ownerId: string, ticketId: string): Promise<TicketMessage[]> {
  const rows = await db
    .select({ id: supportMessages.id, author: supportMessages.author, body: supportMessages.body, createdAt: supportMessages.createdAt })
    .from(supportMessages)
    .where(eq(supportMessages.ticketId, ticketId))
    .orderBy(asc(supportMessages.createdAt), asc(supportMessages.id));
  return openRows(ownerId, rows) as TicketMessage[];
}

/** Solicitação da própria pessoa (de outra conta: não encontrada). */
export async function getTicket(userId: string, id: string): Promise<TicketDetail | null> {
  const [row] = await db
    .select({ ...summaryColumns, device: supportTickets.device, appVersion: supportTickets.appVersion, resolvedAt: supportTickets.resolvedAt })
    .from(supportTickets)
    .where(and(eq(supportTickets.id, id), eq(supportTickets.userId, userId)))
    .limit(1);
  if (!row) return null;
  return { ...(openRow(userId, row) as TicketSummary & { device: string | null; appVersion: string | null; resolvedAt: Date | null }), messageList: await messagesOf(userId, id) };
}

/** Nova mensagem da pessoa: a solicitação volta para "aguardando a equipe" (reabre se estava resolvida). */
export async function addPersonMessage(userId: string, ticketId: string, body: string, now = new Date()): Promise<Result> {
  const [ticket] = await db.select({ id: supportTickets.id }).from(supportTickets).where(and(eq(supportTickets.id, ticketId), eq(supportTickets.userId, userId))).limit(1);
  if (!ticket) return no("Solicitação não encontrada.");
  const sent = await oneAtATime([`suporte:${userId}`], async (tx) => {
    const [recent] = await tx
      .select({ n: count() })
      .from(supportMessages)
      .innerJoin(supportTickets, eq(supportTickets.id, supportMessages.ticketId))
      .where(and(eq(supportTickets.userId, userId), eq(supportMessages.author, "pessoa"), gte(supportMessages.createdAt, new Date(now.getTime() - DAY_MS))));
    if ((recent?.n ?? 0) >= SUPPORT_LIMITS.messagesPerDay) return false;
    await tx.insert(supportMessages).values({ ticketId, author: "pessoa", body: sealFor(userId)(body), createdAt: now });
    await tx.update(supportTickets).set({ status: "aberto", updatedAt: now, resolvedAt: null }).where(eq(supportTickets.id, ticketId));
    return true;
  });
  return sent ? ok(undefined) : no("Muitas mensagens nas últimas 24 horas. Aguarde a resposta da equipe.");
}

export async function resolveTicket(userId: string, ticketId: string, now = new Date()): Promise<Result> {
  const rows = await db
    .update(supportTickets)
    .set({ status: "resolvido", resolvedAt: now, updatedAt: now })
    .where(and(eq(supportTickets.id, ticketId), eq(supportTickets.userId, userId)))
    .returning({ id: supportTickets.id });
  return rows.length ? ok(undefined) : no("Solicitação não encontrada.");
}

/* --------------------------------- Equipe --------------------------------- */

export type AdminTicketRow = TicketSummary & { userId: string; userName: string; userEmail: string };

export async function adminListTickets(filter: { status?: SupportStatus | null; kind?: SupportKind | null } = {}): Promise<AdminTicketRow[]> {
  const where = [filter.status ? eq(supportTickets.status, filter.status) : undefined, filter.kind ? eq(supportTickets.kind, filter.kind) : undefined];
  const rows = await db
    .select({ ...summaryColumns, userId: users.id, userName: users.name, userEmail: users.email })
    .from(supportTickets)
    .innerJoin(users, eq(users.id, supportTickets.userId))
    .where(and(...where))
    // Quem espera a equipe aparece primeiro; dentro disso, a mais antiga primeiro.
    .orderBy(sql`case ${supportTickets.status} when 'aberto' then 0 when 'respondido' then 1 else 2 end`, asc(supportTickets.updatedAt))
    .limit(200);
  return rows.map((row) => openRow(row.userId, row)) as AdminTicketRow[];
}

export async function adminGetTicket(id: string): Promise<(TicketDetail & { userId: string; userName: string; userEmail: string; userPlan: string }) | null> {
  const [row] = await db
    .select({ ...summaryColumns, device: supportTickets.device, appVersion: supportTickets.appVersion, resolvedAt: supportTickets.resolvedAt, userId: users.id, userName: users.name, userEmail: users.email, userPlan: users.plan })
    .from(supportTickets)
    .innerJoin(users, eq(users.id, supportTickets.userId))
    .where(eq(supportTickets.id, id))
    .limit(1);
  if (!row) return null;
  return { ...(openRow(row.userId, row) as unknown as TicketDetail & { userId: string; userName: string; userEmail: string; userPlan: string }), messageList: await messagesOf(row.userId, id) };
}

/** Resposta da equipe: guarda a mensagem, marca como respondida e avisa a pessoa (central e, se permitido, celular). */
export async function adminReply(adminId: string, ticketId: string, body: string, now = new Date()): Promise<Result> {
  const [ticket] = await db.select({ id: supportTickets.id, userId: supportTickets.userId, subject: supportTickets.subject }).from(supportTickets).where(eq(supportTickets.id, ticketId)).limit(1);
  if (!ticket) return no("Solicitação não encontrada.");
  const messageId = await db.transaction(async (tx) => {
    const [m] = await tx.insert(supportMessages).values({ ticketId, author: "equipe", authorId: adminId, body: sealFor(ticket.userId)(body), createdAt: now }).returning({ id: supportMessages.id });
    await tx.update(supportTickets).set({ status: "respondido", updatedAt: now, resolvedAt: null }).where(eq(supportTickets.id, ticketId));
    return m!.id;
  });
  // O texto da resposta não vai na notificação: ela só avisa e abre a conversa.
  await notify(
    ticket.userId,
    {
      category: "suporte",
      title: "A equipe respondeu",
      body: `Sua solicitação “${ticket.subject.open(ticket.userId).slice(0, 80)}” tem uma resposta nova.`,
      url: `/ajuda/solicitacoes/${ticketId}`,
      tag: "suporte",
      dedupeKey: `suporte:${messageId}`,
    },
    { push: await pushAllowed(ticket.userId, "support"), now },
  ).catch((err) => console.error("[suporte] aviso", safeErrorMessage(err)));
  return ok(undefined);
}

export async function adminSetStatus(ticketId: string, status: SupportStatus, now = new Date()): Promise<Result> {
  const rows = await db
    .update(supportTickets)
    .set({ status, updatedAt: now, resolvedAt: status === "resolvido" ? now : null })
    .where(eq(supportTickets.id, ticketId))
    .returning({ id: supportTickets.id });
  return rows.length ? ok(undefined) : no("Solicitação não encontrada.");
}

export type SupportOverview = {
  byStatus: Record<SupportStatus, number>;
  byKind: Array<{ kind: SupportKind; n: number }>;
  /** Mediana, em horas, da primeira resposta da equipe nas solicitações dos últimos 30 dias. */
  medianFirstReplyHours: number | null;
};

export async function supportOverview(now = new Date()): Promise<SupportOverview> {
  const since = new Date(now.getTime() - 30 * DAY_MS);
  const [statusRows, kindRows, replyRows] = await Promise.all([
    db.select({ status: supportTickets.status, n: count() }).from(supportTickets).groupBy(supportTickets.status),
    db.select({ kind: supportTickets.kind, n: count() }).from(supportTickets).where(gte(supportTickets.createdAt, since)).groupBy(supportTickets.kind),
    db.execute<{ hours: number | null }>(sql`
      select percentile_cont(0.5) within group (order by extract(epoch from (r.first_reply - t.created_at)) / 3600.0) as hours
      from support_tickets t
      join lateral (select min(m.created_at) as first_reply from support_messages m where m.ticket_id = t.id and m.author = 'equipe') r on r.first_reply is not null
      where t.created_at >= ${since.toISOString()}::timestamptz
    `),
  ]);
  const byStatus = { aberto: 0, respondido: 0, resolvido: 0 } as Record<SupportStatus, number>;
  for (const r of statusRows) if (r.status in byStatus) byStatus[r.status as SupportStatus] = r.n;
  const hours = replyRows.rows[0]?.hours;
  return {
    byStatus,
    byKind: kindRows.map((r) => ({ kind: r.kind as SupportKind, n: r.n })).sort((a, b) => b.n - a.n),
    medianFirstReplyHours: hours === null || hours === undefined ? null : Math.round(Number(hours) * 10) / 10,
  };
}

/* -------------------------------- Avaliação ------------------------------- */

export async function saveRating(userId: string, score: number, comment: string | null, now = new Date()): Promise<void> {
  await db
    .insert(appRatings)
    .values({ userId, score, comment, createdAt: now, updatedAt: now })
    .onConflictDoUpdate({ target: appRatings.userId, set: { score, comment, updatedAt: now } });
}

export async function getRating(userId: string): Promise<{ score: number; comment: string | null } | null> {
  const [row] = await db.select({ score: appRatings.score, comment: appRatings.comment }).from(appRatings).where(eq(appRatings.userId, userId)).limit(1);
  return row ?? null;
}

export type RatingSummary = { count: number; average: number | null; distribution: number[]; comments: Array<{ score: number; comment: string; at: Date }> };

/** Avaliações de contas reais (contas de teste ficam de fora), sem nomes. */
export async function ratingSummary(): Promise<RatingSummary> {
  const [dist, comments] = await Promise.all([
    db
      .select({ score: appRatings.score, n: count() })
      .from(appRatings)
      .innerJoin(users, eq(users.id, appRatings.userId))
      .where(eq(users.isTest, false))
      .groupBy(appRatings.score),
    db
      .select({ score: appRatings.score, comment: appRatings.comment, at: appRatings.updatedAt })
      .from(appRatings)
      .innerJoin(users, eq(users.id, appRatings.userId))
      .where(and(eq(users.isTest, false), sql`coalesce(${appRatings.comment}, '') <> ''`))
      .orderBy(desc(appRatings.updatedAt))
      .limit(10),
  ]);
  const distribution = [1, 2, 3, 4, 5].map((s) => dist.find((d) => d.score === s)?.n ?? 0);
  const total = distribution.reduce((a, b) => a + b, 0);
  const sum = distribution.reduce((acc, n, i) => acc + n * (i + 1), 0);
  return {
    count: total,
    average: total ? Math.round((sum / total) * 10) / 10 : null,
    distribution,
    comments: comments.map((c) => ({ score: c.score, comment: c.comment ?? "", at: c.at })),
  };
}

/* --------------------------- Primeiros passos ----------------------------- */

export type FirstStep = { key: string; title: string; description: string; href: string; cta: string; article: string; done: boolean };

/**
 * Tutorial interativo: cada passo leva à tela certa e é marcado sozinho quando a pessoa faz de
 * verdade. Uma consulta só, com "existe algum registro?" para cada um.
 */
export async function firstSteps(userId: string): Promise<FirstStep[]> {
  const [row] = await db
    .select({
      prefs: profiles.uiPrefs,
      goals: sql<boolean>`cardinality(${profiles.goals}) > 0`,
      device: sql<boolean>`exists (select 1 from ${pushSubscriptions} where ${pushSubscriptions.userId} = ${userId})`,
      plan: sql<boolean>`exists (select 1 from ${workoutPlans} where ${workoutPlans.userId} = ${userId} and ${workoutPlans.isActive})`,
      session: sql<boolean>`exists (select 1 from ${workoutSessions} where ${workoutSessions.userId} = ${userId} and ${workoutSessions.status} = 'concluida')`,
      water: sql<boolean>`exists (select 1 from ${hydrationLogs} where ${hydrationLogs.userId} = ${userId})`,
      meal: sql<boolean>`exists (select 1 from ${meals} where ${meals.userId} = ${userId}) or exists (select 1 from ${foodEntries} where ${foodEntries.userId} = ${userId})`,
      checkin: sql<boolean>`exists (select 1 from ${wellnessCheckins} where ${wellnessCheckins.userId} = ${userId})`,
    })
    .from(profiles)
    .where(eq(profiles.userId, userId))
    .limit(1);
  const board = Boolean(row?.prefs?.dashboardOrder?.length || row?.prefs?.dashboardHidden?.length);
  return [
    { key: "personalizar", title: "Conte o que você busca", description: "Objetivos, dias de treino e alimentação, em cerca de 1 minuto.", href: "/personalizar", cta: "Personalizar o app", article: "personalizar-o-app", done: Boolean(row?.prefs?.personalizedAt || row?.goals) },
    { key: "ficha", title: "Cadastre ou importe a sua ficha", description: "O treino que você recebeu da academia ou do personal: PDF, foto ou digitado.", href: "/treino/fichas", cta: "Abrir fichas", article: "cadastrar-ficha", done: Boolean(row?.plan) },
    { key: "agua", title: "Registre um copo de água", description: "Um toque por copo ou garrafa.", href: "/nutricao/agua", cta: "Registrar", article: "registrar-agua", done: Boolean(row?.water) },
    { key: "notificacoes", title: "Ative as notificações", description: "Para receber os lembretes mesmo com o app fechado.", href: "/ajustes#notificacoes", cta: "Ativar", article: "ativar-notificacoes", done: Boolean(row?.device) },
    { key: "treino", title: "Registre um treino", description: "Siga a ficha série por série, com o descanso automático.", href: "/treino", cta: "Ir ao treino", article: "treino-ao-vivo", done: Boolean(row?.session) },
    { key: "refeicao", title: "Planeje ou registre uma refeição", description: "Planeje a semana ou anote o que comeu.", href: "/nutricao", cta: "Abrir Nutrição", article: "planejar-a-semana", done: Boolean(row?.meal) },
    { key: "checkin", title: "Faça o check-in de bem-estar", description: "Como você dormiu e acordou, em 20 segundos.", href: "/recuperacao", cta: "Fazer check-in", article: "sono-e-check-in", done: Boolean(row?.checkin) },
    { key: "painel", title: "Personalize a tela Hoje", description: "Deixe só os cartões que importam para você.", href: "/hoje", cta: "Abrir Hoje", article: "personalizar-o-painel", done: board },
  ];
}

/** Exportação de dados (LGPD): as solicitações, mensagens e a avaliação da própria pessoa. */
export async function supportExport(userId: string) {
  const tickets = await db
    .select({ id: supportTickets.id, kind: supportTickets.kind, subject: supportTickets.subject, status: supportTickets.status, area: supportTickets.area, createdAt: supportTickets.createdAt })
    .from(supportTickets)
    .where(eq(supportTickets.userId, userId));
  const messages = tickets.length
    ? await db
        .select({ ticketId: supportMessages.ticketId, author: supportMessages.author, body: supportMessages.body, createdAt: supportMessages.createdAt })
        .from(supportMessages)
        .where(inArray(supportMessages.ticketId, tickets.map((t) => t.id)))
    : [];
  return { tickets: openRows(userId, tickets), messages: openRows(userId, messages), rating: await getRating(userId) };
}

/** Limpeza diária: solicitações resolvidas há mais de 1 ano. */
export async function purgeOldTickets(now = new Date()): Promise<void> {
  await db.delete(supportTickets).where(and(eq(supportTickets.status, "resolvido"), sql`${supportTickets.resolvedAt} < ${new Date(now.getTime() - 365 * DAY_MS).toISOString()}::timestamptz`));
}
