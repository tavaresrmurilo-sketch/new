import "server-only";
import { and, count, eq, gte, inArray, isNull, lt, lte, notExists, sql } from "drizzle-orm";
import { zonedNow } from "@/lib/dates";
import { db } from "@/lib/db";
import { spaceIsTight } from "@/lib/db/size";
import { adminAuditLog, aiDiagnostics, aiUsage, cronRuns, dailyActivity, emailLog, errorLog, familyEvents, featureUsage, foodProducts, notificationLog, profiles, snoozedReminders, usageMinutes, users } from "@/lib/db/schema";
import { endLinksAtAdulthood, purgeScheduledDeletions } from "@/lib/family/service";
import { purgeEmailTokens } from "@/lib/auth/email-tokens";
import { purgePasskeys } from "@/lib/admin/passkeys";
import { purgeLoginCodes } from "@/lib/auth/login-code";
import { purgeAttempts } from "@/lib/auth/rate-limit";
import { purgeSessions } from "@/lib/auth/session";
import { notify, purgeOldNotifications } from "@/lib/notifications";
import { purgeOldTickets } from "@/lib/support";
import { applyDailyCap, computeReminders, selectDue, summaryMinutes, type Reminder, type ReminderInput } from "@/lib/reminders";
import { LOOK_AHEAD_MIN, needsOf, personAt, possibleNow, recipientsWithDevice, reminderInputs, startOfDay, type Person, type Recipient } from "@/lib/reminders-data";
import { recordsOnHold } from "@/lib/env";
import { forEachLimited } from "@/lib/parallel";
import { recordPushes, type PushCount } from "@/lib/push";
import { safeErrorMessage } from "@/lib/safe-log";

/** Lembretes do dia da pessoa (todos, não só os que vencem agora), no fuso dela. */
export async function remindersFor(owner: Recipient, now: Date): Promise<{ reminders: Reminder[]; nowMinutes: number; dayStart: Date }> {
  const person = personAt(owner, now);
  const inputs = await reminderInputs([person]);
  return { reminders: computeReminders(inputs.get(person.profile.userId)!), nowMinutes: person.minutes, dayStart: startOfDay(person, now) };
}

/** Quantos lembretes já saíram hoje para a conta (para o limite diário). */
async function sentSince(userId: string, since: Date): Promise<number> {
  // Lembretes pulados ou adiados pela pessoa não contam como enviados.
  const [row] = await db
    .select({ n: count() })
    .from(notificationLog)
    .where(and(eq(notificationLog.userId, userId), eq(notificationLog.status, "enviado"), gte(notificationLog.sentAt, since)));
  return row?.n ?? 0;
}

/** Entrega os lembretes adiados que venceram (uma tentativa cada); cada um volta à central como aviso novo. */
async function deliverSnoozed(now: Date, pushes: PushCount): Promise<number> {
  const due = await db.select().from(snoozedReminders).where(lte(snoozedReminders.sendAt, now)).limit(200);
  let sent = 0;
  for (const r of due) {
    await db.delete(snoozedReminders).where(eq(snoozedReminders.id, r.id));
    const result = await notify(r.userId, { title: r.title, body: r.body, url: r.url, tag: r.tag, dedupeKey: `adiado:${r.id}` }, { push: true, snooze: true, now, count: pushes });
    sent += result.sent;
  }
  return sent;
}

/**
 * Envia um lembrete só se ainda não tiver saído (chave única por conta). Ele também entra na
 * central de notificações, e o toque no aviso abre a tela dele marcando-o como lido.
 */
async function deliver(userId: string, r: Reminder, now: Date, pushes: PushCount): Promise<{ sent: number; retry: boolean }> {
  const claimed = await db.insert(notificationLog).values({ userId, key: r.key }).onConflictDoNothing().returning({ key: notificationLog.key });
  if (claimed.length === 0) return { sent: 0, retry: false };
  const result = await notify(userId, { title: r.title, body: r.body, url: r.url, tag: r.tag, dedupeKey: r.key }, { push: true, snooze: true, now, count: pushes });
  // Nenhum aparelho recebeu por falha temporária: libera para nova tentativa na próxima execução.
  const retry = result.sent === 0 && result.failed > 0;
  if (retry) await db.delete(notificationLog).where(and(eq(notificationLog.userId, userId), eq(notificationLog.key, r.key)));
  return { sent: result.sent, retry };
}

const idOf = (person: Person) => person.profile.userId;
const logKey = (userId: string, key: string) => `${userId} ${key}`;

/** Destes lembretes, os que já saíram (ou que a pessoa pulou ou adiou). */
async function alreadyOut(list: Array<{ userId: string; key: string }>): Promise<Set<string>> {
  if (list.length === 0) return new Set();
  const rows = await db
    .select({ userId: notificationLog.userId, key: notificationLog.key })
    .from(notificationLog)
    .innerJoin(sql`unnest(${sql.param(list.map((r) => r.userId))}::uuid[], ${sql.param(list.map((r) => r.key))}::text[]) as item(user_id, key)`, sql`item.user_id = ${notificationLog.userId} and item.key = ${notificationLog.key}`);
  return new Set(rows.map((r) => logKey(r.userId, r.key)));
}

/** Lê de todas as contas juntas. Se falhar (um registro estragado, por exemplo), divide até achar a conta: o problema de uma não para as outras. */
async function inputsOf(people: Person[], needs: (person: Person) => ReturnType<typeof needsOf>): Promise<Map<string, ReminderInput>> {
  if (people.length === 0) return new Map();
  try {
    return await reminderInputs(people, needs);
  } catch (err) {
    if (people.length === 1) {
      console.error("[lembretes] falha para uma conta", safeErrorMessage(err));
      return new Map();
    }
    const half = Math.ceil(people.length / 2);
    const [first, second] = [await inputsOf(people.slice(0, half), needs), await inputsOf(people.slice(half), needs)];
    return new Map([...first, ...second]);
  }
}

/** Quem recebe, com o "agora" de cada um. */
async function peopleWithDevice(now: Date): Promise<Person[]> {
  return (await recipientsWithDevice()).flatMap((recipient) => {
    try {
      return [personAt(recipient, now)];
    } catch (err) {
      console.error("[lembretes] falha para uma conta", safeErrorMessage(err));
      return [];
    }
  });
}

/** Até quando nenhum lembrete vence, no máximo por `LOOK_AHEAD_MIN`. Perto de uma mudança de relógio, não arrisca. */
async function nothingUntil(people: Person[], waits: Array<number | null>, now: Date): Promise<Date | null> {
  const horizon = new Date(now.getTime() + LOOK_AHEAD_MIN * 60_000);
  for (const [timezone, minutes] of new Map(people.map((p) => [p.profile.timezone, p.minutes]))) {
    if (zonedNow(timezone, horizon).minutes !== (minutes + LOOK_AHEAD_MIN) % (24 * 60)) return null;
  }
  const [snoozed] = await db.select({ at: sql<string | null>`min(${snoozedReminders.sendAt})::text` }).from(snoozedReminders);
  const minute = now.getTime() - (now.getTime() % 60_000);
  const times = [horizon.getTime(), ...waits.filter((wait) => wait !== null).map((wait) => minute + wait * 60_000), ...(snoozed?.at ? [new Date(snoozed.at).getTime()] : [])];
  return new Date(Math.min(...times));
}

export type ReminderRun = {
  users: number;
  checked: number;
  due: number;
  sent: number;
  snoozed: number;
  /** Até quando nada vence: as visitas até lá não precisam do banco (lib/visits.ts). Nulo: a próxima precisa. */
  next: Date | null;
};

/** A hospedagem encerra um pedido aos 5 minutos: antes disso, a visita para de começar envios e deixa o resto para a próxima. */
const STOP_AFTER_MS = 4 * 60_000;

/**
 * Executado a cada 15 minutos por um agendador externo (ver README). Primeiro calcula, só com os horários de cada
 * conta, o que pode vencer agora; depois lê os registros apenas de quem tem algo que ainda não saiu. As consultas são
 * de todas as contas juntas, e uma falha numa conta não afeta as outras.
 */
export async function runReminders(now = new Date()): Promise<ReminderRun> {
  const started = performance.now();
  const pushes: PushCount = { sent: 0, failed: 0 };
  let retry = false;
  const failed = (what: string) => (err: unknown) => {
    console.error(`[lembretes] falha ${what}`, safeErrorMessage(err));
    retry = true;
  };
  const snoozed = (await deliverSnoozed(now, pushes).catch(failed("nos adiados"))) ?? 0;
  const people = await peopleWithDevice(now);
  const possible = await possibleNow(people, failed("para uma conta"));
  const openNow = (person: Person) => possible.get(idOf(person))?.now ?? [];
  const out = await alreadyOut(people.flatMap((person) => openNow(person).map((r) => ({ userId: idOf(person), key: r.key }))));
  const toCheck = people.filter((person) => openNow(person).some((r) => !out.has(logKey(idOf(person), r.key))));
  const inputs = await inputsOf(toCheck, (person) => needsOf(openNow(person)));
  let due = 0;
  let sent = 0;
  // As conexões com o banco são poucas (o pool serverless tem 5); quase todo o tempo daqui é esperando o envio.
  await forEachLimited(toCheck, 8, async (person) => {
    if (performance.now() - started > STOP_AFTER_MS) return void (retry = true);
    const userId = idOf(person);
    try {
      const input = inputs.get(userId);
      if (!input) return void (retry = true);
      let list = selectDue(computeReminders(input), person.minutes).filter((r) => !out.has(logKey(userId, r.key)));
      const cap = person.prefs.maxPerDay ?? 0;
      if (cap > 0 && list.length > 0) list = applyDailyCap(list, await sentSince(userId, startOfDay(person, now)), cap);
      for (const r of list) {
        due += 1;
        const result = await deliver(userId, r, now, pushes);
        sent += result.sent;
        retry ||= result.retry;
      }
    } catch (err) {
      failed("para uma conta")(err);
    }
  });
  await recordPushes(pushes);
  const next = retry ? null : await nothingUntil(people, [...possible.values()].map((p) => p.next), now);
  return { users: people.length, checked: toCheck.length, due, sent, snoozed, next };
}

/** O cron diário tem outras tarefas depois do resumo, nos mesmos 5 minutos. */
const DIGEST_STOP_AFTER_MS = 2 * 60_000;

/**
 * Resumo do dia para quem só tem o cron diário da Vercel (plano gratuito): envia uma vez por dia,
 * depois do horário escolhido para o resumo (padrão: logo depois de acordar) e antes do meio-dia.
 */
export async function runMorningDigest(now = new Date()): Promise<number> {
  const started = performance.now();
  const summaryKey = (person: Person) => `resumo:${person.date}`;
  const eligible = (await peopleWithDevice(now)).filter(
    ({ profile, prefs, minutes }) => prefs.dailySummary && minutes >= summaryMinutes(prefs, profile.wakeTime) && minutes < 12 * 60,
  );
  const out = await alreadyOut(eligible.map((person) => ({ userId: idOf(person), key: summaryKey(person) })));
  const inputs = await inputsOf(eligible.filter((person) => !out.has(logKey(idOf(person), summaryKey(person)))), () => needsOf([{ key: "resumo:" }]));
  const pushes: PushCount = { sent: 0, failed: 0 };
  await forEachLimited([...inputs], 8, async ([userId, input]) => {
    if (performance.now() - started > DIGEST_STOP_AFTER_MS) return;
    try {
      const summary = computeReminders(input).find((r) => r.key.startsWith("resumo:"));
      if (summary) await deliver(userId, summary, now, pushes);
    } catch (err) {
      console.error("[resumo] falha para uma conta", safeErrorMessage(err));
    }
  });
  await recordPushes(pushes);
  return pushes.sent;
}

/** Nome usado pelas contas dos testes ponta a ponta (tests/e2e/env.ts). */
export const E2E_ACCOUNT_NAME = "Alex Teste";

/** Erros e execuções agendadas por 30 dias; envios de e-mail por 90 dias; auditoria do painel por 1 ano. */
async function purgeOperationRecords(now: Date): Promise<void> {
  const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000);
  await Promise.all([
    db.delete(errorLog).where(lt(errorLog.createdAt, daysAgo(30))),
    db.delete(cronRuns).where(lt(cronRuns.startedAt, daysAgo(30))),
    db.delete(emailLog).where(lt(emailLog.createdAt, daysAgo(90))),
    db.delete(adminAuditLog).where(lt(adminAuditLog.createdAt, daysAgo(365))),
  ]);
}

/** Limpeza diária de registros temporários. */
export async function dailyCleanup(now = new Date()): Promise<void> {
  const dayAgo = new Date(now.getTime() - 86_400_000);
  const weekAgo = new Date(now.getTime() - 7 * 86_400_000);
  const quarterAgo = new Date(now.getTime() - 90 * 86_400_000);
  await Promise.all([
    db.delete(notificationLog).where(lt(notificationLog.sentAt, weekAgo)),
    // Central de notificações: histórico de 90 dias (menos para a rotina, com o banco perto de encher). Suporte: resolvidas há mais de 1 ano.
    spaceIsTight().then((tight) => purgeOldNotifications(now, tight)),
    purgeOldTickets(now),
    purgeSessions(now),
    purgeAttempts(now),
    purgeEmailTokens(now),
    purgeLoginCodes(now),
    purgePasskeys(now),
    // Caixa de saída de testes: 1 dia.
    db.delete(emailLog).where(and(eq(emailLog.provider, "teste"), lt(emailLog.createdAt, dayAgo))),
    // Registros de operação: ficam enquanto houver um incidente em apuração (RETENTION_HOLD_UNTIL).
    recordsOnHold(now) ? null : purgeOperationRecords(now),
    // IA externa: consumo por pessoa e diagnósticos por 90 dias (só números e resultados de teste).
    db.delete(aiUsage).where(lt(aiUsage.date, quarterAgo.toISOString().slice(0, 10))),
    db.delete(aiDiagnostics).where(lt(aiDiagnostics.createdAt, quarterAgo)),
    // Métricas por 400 dias.
    db.delete(dailyActivity).where(lt(dailyActivity.date, new Date(now.getTime() - 400 * 86_400_000).toISOString().slice(0, 10))),
    db.delete(featureUsage).where(lt(featureUsage.date, new Date(now.getTime() - 400 * 86_400_000).toISOString().slice(0, 10))),
    // Cache público do código de barras: "não encontrado" por 7 dias; produtos por 120 dias.
    db.delete(foodProducts).where(and(eq(foodProducts.found, false), lt(foodProducts.fetchedAt, weekAgo))),
    db.delete(foodProducts).where(lt(foodProducts.fetchedAt, new Date(now.getTime() - 120 * 86_400_000))),
    // Painel da família: exclusões pedidas pelo responsável que venceram (7 dias), vínculos de quem
    // fez 18 anos, tempo de uso por 90 dias e histórico da supervisão por 1 ano.
    purgeScheduledDeletions(now),
    endLinksAtAdulthood(now),
    db.delete(usageMinutes).where(lt(usageMinutes.date, quarterAgo.toISOString().slice(0, 10))),
    db.delete(familyEvents).where(lt(familyEvents.createdAt, new Date(now.getTime() - 365 * 86_400_000))),
    // Cadastros que exigiam confirmação e não foram confirmados em 7 dias liberam o e-mail (quem já usa
    // a conta tem perfil e nunca entra aqui).
    db
      .delete(users)
      .where(
        and(
          eq(users.verificationRequired, true),
          isNull(users.emailVerifiedAt),
          lt(users.createdAt, weekAgo),
          notExists(db.select({ one: sql`1` }).from(profiles).where(eq(profiles.userId, users.id))),
        ),
      ),
    // Contas dos testes automáticos contra produção (marcadas como teste, e-mail
    // "e2e.<código>@example.com" ou "push.<código>@example.com" e nome de teste): o próprio teste
    // exclui a conta no fim; isto só remove as que uma execução interrompida deixou, depois de 6 horas.
    db
      .delete(users)
      .where(
        and(
          eq(users.isTest, true),
          sql`${users.email} ~ '^(e2e|push)\\.[a-z0-9]+@example\\.com$'`,
          inArray(users.name, [E2E_ACCOUNT_NAME, "Teste Push"]),
          lt(users.createdAt, new Date(now.getTime() - 6 * 3_600_000)),
        ),
      ),
  ]);
}
