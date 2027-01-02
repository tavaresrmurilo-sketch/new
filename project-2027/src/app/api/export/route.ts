import { eq, inArray } from "drizzle-orm";
import { NextResponse } from "next/server";
import { referralStats } from "@/lib/referrals";
import { supportExport } from "@/lib/support";
import { familyExport } from "@/lib/family/service";
import { trackFeature } from "@/lib/activity";
import { takeSlot } from "@/lib/auth/rate-limit";
import { getSession, getProfile } from "@/lib/auth/session";
import { APP_NAME, FILE_PREFIX } from "@/lib/brand";
import { zonedNow } from "@/lib/dates";
import { pointsExport } from "@/lib/data/points";
import { openRows } from "@/lib/data-crypto";
import { db } from "@/lib/db";
import * as t from "@/lib/db/schema";
import { openCheckin, openProfile, openSleep } from "@/lib/health-numbers";

export const dynamic = "force-dynamic";

/**
 * Exporta todos os dados da conta em JSON (portabilidade, LGPD art. 18). Inclui também as
 * tabelas de versões anteriores (competições, notas e índices), para nada se perder.
 * Não inclui segredos: senha, sessões, tokens do Google, chaves de notificação. Os textos cifrados
 * no banco saem abertos: o arquivo é da própria pessoa.
 */
export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  const userId = session.user.id;
  if (!(await takeSlot(`export:${userId}`, 10, 60))) return NextResponse.json({ error: "Muitas cópias seguidas. Aguarde alguns minutos." }, { status: 429 });
  await trackFeature(userId, "exportacao");
  const profile = await getProfile(userId);

  const [
    tasks,
    events,
    habits,
    habitLogs,
    exercises,
    plans,
    sessions,
    recipes,
    favorites,
    pantry,
    shopping,
    meals,
    records,
    competitions,
    results,
    dives,
    goals,
    standards,
    journal,
    sleep,
    hydration,
    checkins,
    restDays,
    mobility,
    conversations,
    messages,
    shareLinks,
    foodDiary,
    memories,
    inbox,
  ] = await Promise.all([
    db.select().from(t.tasks).where(eq(t.tasks.userId, userId)),
    db.select().from(t.events).where(eq(t.events.userId, userId)),
    db.select().from(t.habits).where(eq(t.habits.userId, userId)),
    db.select().from(t.habitLogs).where(eq(t.habitLogs.userId, userId)),
    db.select().from(t.exercises).where(eq(t.exercises.userId, userId)),
    db.select().from(t.workoutPlans).where(eq(t.workoutPlans.userId, userId)),
    db.select().from(t.workoutSessions).where(eq(t.workoutSessions.userId, userId)),
    db.select().from(t.recipes).where(eq(t.recipes.userId, userId)),
    db.select().from(t.recipeFavorites).where(eq(t.recipeFavorites.userId, userId)),
    db.select().from(t.pantryItems).where(eq(t.pantryItems.userId, userId)),
    db.select().from(t.shoppingItems).where(eq(t.shoppingItems.userId, userId)),
    db.select().from(t.meals).where(eq(t.meals.userId, userId)),
    db.select().from(t.personalRecords).where(eq(t.personalRecords.userId, userId)),
    db.select().from(t.competitions).where(eq(t.competitions.userId, userId)),
    db.select().from(t.competitionResults).where(eq(t.competitionResults.userId, userId)),
    db.select().from(t.diveScores).where(eq(t.diveScores.userId, userId)),
    db.select().from(t.goals).where(eq(t.goals.userId, userId)),
    db.select().from(t.qualifyingStandards).where(eq(t.qualifyingStandards.userId, userId)),
    db.select().from(t.journalEntries).where(eq(t.journalEntries.userId, userId)),
    db.select().from(t.sleepLogs).where(eq(t.sleepLogs.userId, userId)),
    db.select().from(t.hydrationLogs).where(eq(t.hydrationLogs.userId, userId)),
    db.select().from(t.wellnessCheckins).where(eq(t.wellnessCheckins.userId, userId)),
    db.select().from(t.restDays).where(eq(t.restDays.userId, userId)),
    db.select().from(t.mobilityLogs).where(eq(t.mobilityLogs.userId, userId)),
    db.select().from(t.aiConversations).where(eq(t.aiConversations.userId, userId)),
    db.select().from(t.aiMessages).where(eq(t.aiMessages.userId, userId)),
    db
      .select({ id: t.shareLinks.id, label: t.shareLinks.label, createdAt: t.shareLinks.createdAt, expiresAt: t.shareLinks.expiresAt, revokedAt: t.shareLinks.revokedAt })
      .from(t.shareLinks)
      .where(eq(t.shareLinks.userId, userId)),
    db.select().from(t.foodEntries).where(eq(t.foodEntries.userId, userId)),
    db.select({ id: t.aiMemories.id, content: t.aiMemories.content, createdAt: t.aiMemories.createdAt }).from(t.aiMemories).where(eq(t.aiMemories.userId, userId)),
    db
      .select({ category: t.notifications.category, title: t.notifications.title, body: t.notifications.body, createdAt: t.notifications.createdAt, readAt: t.notifications.readAt })
      .from(t.notifications)
      .where(eq(t.notifications.userId, userId)),
  ]);

  const planIds = plans.map((p) => p.id);
  const sessionIds = sessions.map((s) => s.id);
  const [planItems, sets] = await Promise.all([
    planIds.length ? db.select().from(t.workoutPlanExercises).where(inArray(t.workoutPlanExercises.planId, planIds)) : [],
    sessionIds.length ? db.select().from(t.workoutSets).where(inArray(t.workoutSets.sessionId, sessionIds)) : [],
  ]);

  const [[account], logins] = await Promise.all([
    db
      .select({
        birthDate: t.users.birthDate,
        emailVerifiedAt: t.users.emailVerifiedAt,
        termsAcceptedAt: t.users.termsAcceptedAt,
        healthConsentAt: t.users.healthConsentAt,
        guardianEmail: t.users.guardianEmail,
        guardianConfirmedAt: t.users.guardianConfirmedAt,
        createdAt: t.users.createdAt,
        signupSource: t.users.signupSource,
        referralCode: t.users.referralCode,
      })
      .from(t.users)
      .where(eq(t.users.id, userId))
      .limit(1),
    db.select({ provider: t.oauthAccounts.provider, email: t.oauthAccounts.email, createdAt: t.oauthAccounts.createdAt }).from(t.oauthAccounts).where(eq(t.oauthAccounts.userId, userId)),
  ]);
  // Uso, aparelhos, plano e conexão com o Google: também são dados da pessoa (sem nenhuma chave ou token).
  const [activeDays, featuresUsed, devices, pushDevices, [calendar], [plan], planHistory, passkeys] = await Promise.all([
    db.select({ date: t.dailyActivity.date }).from(t.dailyActivity).where(eq(t.dailyActivity.userId, userId)),
    db.select({ date: t.featureUsage.date, feature: t.featureUsage.feature, count: t.featureUsage.count }).from(t.featureUsage).where(eq(t.featureUsage.userId, userId)),
    db.select({ method: t.sessions.method, device: t.sessions.userAgent, createdAt: t.sessions.createdAt, lastSeenAt: t.sessions.lastSeenAt }).from(t.sessions).where(eq(t.sessions.userId, userId)),
    db.select({ device: t.pushSubscriptions.userAgent, createdAt: t.pushSubscriptions.createdAt }).from(t.pushSubscriptions).where(eq(t.pushSubscriptions.userId, userId)),
    db.select({ email: t.googleAccounts.email, connectedAt: t.googleAccounts.connectedAt, showEvents: t.googleAccounts.showEvents, aiAllowedAt: t.googleAccounts.aiAllowedAt, aiAllowedProvider: t.googleAccounts.aiAllowedProvider }).from(t.googleAccounts).where(eq(t.googleAccounts.userId, userId)),
    db.select({ plan: t.users.plan }).from(t.users).where(eq(t.users.id, userId)),
    db.select({ event: t.subscriptionEvents.event, plan: t.subscriptionEvents.plan, premiumUntil: t.subscriptionEvents.premiumUntil, createdAt: t.subscriptionEvents.createdAt }).from(t.subscriptionEvents).where(eq(t.subscriptionEvents.userId, userId)),
    db.select({ label: t.adminPasskeys.label, createdAt: t.adminPasskeys.createdAt, lastUsedAt: t.adminPasskeys.lastUsedAt, revokedAt: t.adminPasskeys.revokedAt }).from(t.adminPasskeys).where(eq(t.adminPasskeys.userId, userId)),
  ]);
  const own = <R extends object>(rows: R[]) => openRows(userId, rows);
  const tz = profile?.timezone ?? "America/Sao_Paulo";
  const today = zonedNow(tz).date;
  const payload = {
    app: APP_NAME,
    exportedAt: new Date().toISOString(),
    user: {
      name: session.user.name,
      email: session.user.email,
      birthDate: account?.birthDate ?? null,
      emailVerifiedAt: account?.emailVerifiedAt ?? null,
      termsAcceptedAt: account?.termsAcceptedAt ?? null,
      healthConsentAt: account?.healthConsentAt ?? null,
      guardianEmail: account?.guardianEmail ?? null,
      guardianConfirmedAt: account?.guardianConfirmedAt ?? null,
      createdAt: account?.createdAt ?? null,
      signupSource: account?.signupSource ?? null,
      linkedLogins: logins,
    },
    // Convites: o seu código e as contagens (sem dados de quem entrou pelo convite).
    invites: { code: account?.referralCode ?? null, ...(await referralStats(userId)) },
    profile: profile ? openProfile(userId, profile) : null,
    agenda: { tasks, events, habits, habitLogs },
    training: { customExercises: exercises, plans, planItems, sessions, sets },
    nutrition: { recipes, favorites, pantry, shopping, meals, foodDiary },
    sports: { competitions, results, dives, records, goals, standards, journal: own(journal) },
    recovery: { sleep: sleep.map((r) => openSleep(userId, r)), hydration, checkins: checkins.map((r) => openCheckin(userId, r)), restDays: own(restDays), mobility },
    assistant: { conversations: own(conversations), messages: own(messages), memories: own(memories) },
    instructorLinks: shareLinks,
    // Pontos por dia e a participação no ranking (com o apelido), se houver.
    points: await pointsExport(userId),
    // Central de notificações: todo o histórico guardado.
    notifications: inbox,
    // Central de suporte: solicitações, mensagens e a avaliação do app.
    support: await supportExport(userId),
    // Painel da família: responsáveis, permissões, tempo de uso por dia e histórico da supervisão.
    family: await familyExport(userId),
    // Dias de uso, funções usadas, aparelhos conectados, plano e conexão com o Google Agenda.
    usage: { activeDays: activeDays.map((d) => d.date), features: featuresUsed },
    devices: { signedIn: devices, notifications: pushDevices, passkeys },
    plan: { current: plan?.plan ?? "free", history: planHistory },
    googleCalendar: calendar ?? null,
  };
  return new NextResponse(JSON.stringify(payload, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="${FILE_PREFIX}-dados-${today}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
