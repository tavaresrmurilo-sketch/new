"use server";

import { and, eq, isNull, ne } from "drizzle-orm";
import { redirect } from "next/navigation";
import { z } from "zod";
import { done, fail, parse, revalidateApp, type ActionResult } from "@/lib/actions";
import { hashPassword, passwordProblem, verifyPassword } from "@/lib/auth/password";
import { isRateLimited, recordAttempt } from "@/lib/auth/rate-limit";
import { destroyOtherSessions, destroySession, getSession, requireUser } from "@/lib/auth/session";
import { pingAnthropic } from "@/lib/ai/anthropic";
import { pingOpenAi } from "@/lib/ai/openai";
import { getContext } from "@/lib/context";
import { db } from "@/lib/db";
import { googleAccounts, profiles, sessions, shareLinks, users, type MealTimes, type NotificationPrefs } from "@/lib/db/schema";
import { aiConfig } from "@/lib/env";
import { disconnectGoogle, getGoogleAccount } from "@/lib/google";
import { ALLERGEN_LABEL, DIET_LABEL } from "@/lib/nutrition/ingredients";
import { MEAL_SLOTS } from "@/lib/nutrition/slots";
import { DEFAULT_NOTIFICATION_PREFS, isValidTimezone } from "@/lib/profile-defaults";
import { ACTIVITIES, ADULT_AGE, ageOn, isLevel, isPlace, sanitizeGoals } from "@/lib/profile-options";
import { countSubscriptions, pushAvailable, sendPush } from "@/lib/push";
import { hashShareToken, listActiveShareLinks, MAX_ACTIVE_LINKS, newShareToken } from "@/lib/share-links";
import { checkbox, formToObject, splitList, zIntIn, zOptionalDate, zOptionalText, zTime, zUuid, zWeekdays } from "@/lib/validation";

async function saveProfile(userId: string, values: Partial<typeof profiles.$inferInsert>): Promise<void> {
  await db
    .update(profiles)
    .set({ ...values, updatedAt: new Date() })
    .where(eq(profiles.userId, userId));
  revalidateApp();
}

/* --------------------------------- Perfil --------------------------------- */

const basicsSchema = z.object({
  name: z.string().trim().min(2, { error: "Informe seu nome." }).max(60, { error: "Nome muito longo." }),
  timezone: z.string().trim().max(60),
});

export async function updateBasics(formData: FormData): Promise<ActionResult> {
  const { user } = await getContext();
  const parsed = parse(basicsSchema, formToObject(formData));
  if (!parsed.ok) return fail(parsed.error);
  if (!isValidTimezone(parsed.data.timezone)) return fail("Fuso horário inválido.");
  await db.update(users).set({ name: parsed.data.name }).where(eq(users.id, user.id));
  await saveProfile(user.id, { timezone: parsed.data.timezone });
  return done("Perfil atualizado.");
}

/* -------------------------------- Objetivos -------------------------------- */

const goalsSchema = z.object({
  goals: z.array(z.string().max(40)).max(10),
  experienceLevel: z.string().refine(isLevel, { error: "Escolha seu nível de experiência." }),
  trainingPlace: z.string().refine(isPlace, { error: "Escolha onde você treina." }),
  activities: z.array(z.enum(ACTIVITIES.map((a) => a.value) as [string, ...string[]])).max(12),
  limitations: zOptionalText(300),
});

export async function updateGoals(formData: FormData): Promise<ActionResult> {
  const { user, today } = await getContext();
  const parsed = parse(goalsSchema, formToObject(formData, ["goals", "activities"]));
  if (!parsed.ok) return fail(parsed.error);
  const [account] = await db.select({ birthDate: users.birthDate }).from(users).where(eq(users.id, user.id)).limit(1);
  const goals = sanitizeGoals(parsed.data.goals, ageOn(account?.birthDate, today));
  if (goals.length === 0) return fail("Escolha pelo menos um objetivo (até 3).");
  await saveProfile(user.id, {
    goals,
    experienceLevel: parsed.data.experienceLevel,
    trainingPlace: parsed.data.trainingPlace,
    activities: parsed.data.activities,
    limitations: parsed.data.limitations,
  });
  return done("Objetivos atualizados.");
}

/* ------------------------------ Marco pessoal ------------------------------ */

const milestoneSchema = z.object({
  returnDate: zOptionalDate,
  returnTime: zTime,
  returnLabel: z.string().trim().min(3, { error: "Dê um nome para o marco (ex.: Corrida de 5 km)." }).max(80),
});

export async function updateMilestone(formData: FormData): Promise<ActionResult> {
  const { user, today } = await getContext();
  const parsed = parse(milestoneSchema, formToObject(formData));
  if (!parsed.ok) return fail(parsed.error);
  if (parsed.data.returnDate && parsed.data.returnDate < today) return fail("Escolha uma data a partir de hoje.");
  await saveProfile(user.id, parsed.data);
  return done(parsed.data.returnDate ? "Marco salvo. A contagem regressiva aparece no painel." : "Marco removido do painel.");
}

/* --------------------------------- Rotina --------------------------------- */

const routineSchema = z.object({
  wakeTime: zTime,
  sleepTime: zTime,
  gymDays: zWeekdays,
  gymTime: zTime,
  gymDurationMin: zIntIn(10, 240, "Duração do treino"),
});

export async function updateRoutine(formData: FormData): Promise<ActionResult> {
  const { user } = await getContext();
  const parsed = parse(routineSchema, formToObject(formData, ["gymDays"]));
  if (!parsed.ok) return fail(parsed.error);
  const mealTimes = {} as MealTimes;
  for (const slot of MEAL_SLOTS) {
    const time = parse(zTime, formData.get(`meal_${slot}`));
    if (!time.ok) return fail("Confira os horários das refeições.");
    mealTimes[slot] = { time: time.data, enabled: checkbox(formData, `meal_${slot}_on`) };
  }
  if (!Object.values(mealTimes).some((m) => m.enabled)) return fail("Deixe pelo menos uma refeição ativa.");
  await saveProfile(user.id, { ...parsed.data, mealTimes });
  return done("Rotina atualizada.");
}

/* ------------------------------- Alimentação ------------------------------ */

const foodSchema = z.object({
  dietaryPattern: z.enum(Object.keys(DIET_LABEL) as [string, ...string[]]),
  allergies: z.array(z.enum(Object.keys(ALLERGEN_LABEL) as [string, ...string[]])).max(12),
  dislikes: z.string().max(600).optional(),
  likes: z.string().max(600).optional(),
  hydrationGoalMl: zIntIn(500, 6000, "Meta de hidratação"),
});

export async function updateFood(formData: FormData): Promise<ActionResult> {
  const { user } = await getContext();
  const parsed = parse(foodSchema, formToObject(formData, ["allergies"]));
  if (!parsed.ok) return fail(parsed.error);
  await saveProfile(user.id, {
    dietaryPattern: parsed.data.dietaryPattern,
    allergies: parsed.data.allergies,
    dislikes: splitList(parsed.data.dislikes),
    likes: splitList(parsed.data.likes),
    hydrationGoalMl: parsed.data.hydrationGoalMl,
  });
  return done("Preferências de alimentação salvas.");
}

/* -------------------------------- Segurança ------------------------------- */

const passwordSchema = z.object({
  current: z.string().min(1, { error: "Informe a senha atual." }).max(128),
  next: z.string().max(128),
  confirm: z.string().max(128),
});

export async function changePassword(formData: FormData): Promise<ActionResult> {
  const session = await getSession();
  if (!session) redirect("/entrar");
  const parsed = parse(passwordSchema, formToObject(formData));
  if (!parsed.ok) return fail(parsed.error);
  const key = `password:${session.user.id}`;
  if (await isRateLimited(key, 5, 15)) return fail("Muitas tentativas. Aguarde 15 minutos.");
  const [row] = await db.select({ passwordHash: users.passwordHash }).from(users).where(eq(users.id, session.user.id)).limit(1);
  if (!row || !(await verifyPassword(parsed.data.current, row.passwordHash))) {
    await recordAttempt(key, false);
    return fail("Senha atual incorreta.");
  }
  const problem = passwordProblem(parsed.data.next);
  if (problem) return fail(problem);
  if (parsed.data.next !== parsed.data.confirm) return fail("A confirmação não confere com a nova senha.");
  if (parsed.data.next === parsed.data.current) return fail("A nova senha precisa ser diferente da atual.");
  await db
    .update(users)
    .set({ passwordHash: await hashPassword(parsed.data.next), passwordChangedAt: new Date() })
    .where(eq(users.id, session.user.id));
  await recordAttempt(key, true);
  const ended = await destroyOtherSessions(session.user.id, session.sessionId);
  revalidateApp();
  return done(ended > 0 ? `Senha alterada. ${ended} ${ended === 1 ? "outro aparelho foi desconectado" : "outros aparelhos foram desconectados"}.` : "Senha alterada.");
}

export async function revokeSession(id: string): Promise<ActionResult> {
  const session = await getSession();
  if (!session) redirect("/entrar");
  const parsed = parse(zUuid, id);
  if (!parsed.ok) return fail(parsed.error);
  if (parsed.data === session.sessionId) return fail("Para sair deste aparelho, use “Sair”.");
  await db.delete(sessions).where(and(eq(sessions.id, parsed.data), eq(sessions.userId, session.user.id), ne(sessions.id, session.sessionId)));
  revalidateApp();
  return done("Aparelho desconectado.");
}

export async function revokeOtherSessions(): Promise<ActionResult> {
  const session = await getSession();
  if (!session) redirect("/entrar");
  const ended = await destroyOtherSessions(session.user.id, session.sessionId);
  revalidateApp();
  return done(ended > 0 ? `${ended} ${ended === 1 ? "aparelho desconectado" : "aparelhos desconectados"}.` : "Nenhum outro aparelho conectado.");
}

/* ---------------------------------- Conta --------------------------------- */

export async function deleteAccount(formData: FormData): Promise<ActionResult> {
  const user = await requireUser();
  const password = formData.get("password");
  const confirmation = String(formData.get("confirmation") ?? "").trim().toUpperCase();
  if (confirmation !== "EXCLUIR") return fail("Digite EXCLUIR para confirmar.");
  if (typeof password !== "string" || !password) return fail("Informe sua senha.");
  const key = `delete:${user.id}`;
  if (await isRateLimited(key, 5, 15)) return fail("Muitas tentativas. Aguarde 15 minutos.");
  const [row] = await db.select({ passwordHash: users.passwordHash }).from(users).where(eq(users.id, user.id)).limit(1);
  if (!row || !(await verifyPassword(password, row.passwordHash))) {
    await recordAttempt(key, false);
    return fail("Senha incorreta.");
  }
  // Revoga o acesso ao Google Agenda antes de apagar (se estiver conectado).
  await disconnectGoogle(user.id).catch(() => {});
  await destroySession();
  // Todas as tabelas do usuário usam ON DELETE CASCADE.
  await db.delete(users).where(eq(users.id, user.id));
  redirect("/entrar?conta=excluida");
}

/* -------------------------------- Assistente ------------------------------- */

export async function updateAssistant(formData: FormData): Promise<ActionResult> {
  const { user, profile, today } = await getContext();
  const enabled = checkbox(formData, "aiEnabled");
  if (!enabled) {
    // Desativar também retira o consentimento: para voltar, a pessoa consente de novo.
    await saveProfile(user.id, { aiEnabled: false, aiConsentAt: null });
    return done("IA desativada: o assistente usará o modo básico.");
  }
  const [account] = await db.select({ birthDate: users.birthDate }).from(users).where(eq(users.id, user.id)).limit(1);
  const age = ageOn(account?.birthDate, today);
  if (age === null || age < ADULT_AGE) return fail("O assistente com IA está disponível a partir de 18 anos. O modo básico continua ativo.");
  if (!profile.aiConsentAt && !checkbox(formData, "aiConsent")) {
    return fail("Para ativar a IA, confirme que leu e concorda com o envio dos dados descritos.");
  }
  await saveProfile(user.id, { aiEnabled: true, aiConsentAt: profile.aiConsentAt ?? new Date() });
  return done("IA ativada no assistente.");
}

export async function testAiConnection(): Promise<ActionResult> {
  const { user } = await getContext();
  const config = aiConfig();
  if (!config) return fail("Nenhuma chave de IA configurada no servidor.");
  const key = `aitest:${user.id}`;
  if (await isRateLimited(key, 5, 10)) return fail("Muitos testes seguidos. Aguarde alguns minutos.");
  await recordAttempt(key, false);
  const result = config.provider === "openai" ? await pingOpenAi(config) : await pingAnthropic(config);
  if (!result.ok) return fail(`Falha na conexão: ${result.error}`);
  return done(`Conexão funcionando (${config.model}).`);
}

/* ------------------------------- Notificações ------------------------------ */

const notificationSchema = z.object({
  gymMinutesBefore: zIntIn(0, 180, "Antecedência do treino"),
  hydrationIntervalMin: zIntIn(60, 240, "Intervalo da água"),
  sleepMinutesBefore: zIntIn(0, 120, "Antecedência do sono"),
  stretchTime: zTime,
  habitsTime: zTime,
  movementTime: zTime,
});

export async function updateNotificationPrefs(formData: FormData): Promise<ActionResult> {
  const { user } = await getContext();
  const parsed = parse(notificationSchema, formToObject(formData));
  if (!parsed.ok) return fail(parsed.error);
  const prefs: NotificationPrefs = {
    ...DEFAULT_NOTIFICATION_PREFS,
    ...parsed.data,
    agenda: checkbox(formData, "agenda"),
    tasks: checkbox(formData, "tasks"),
    gym: checkbox(formData, "gym"),
    meals: checkbox(formData, "meals"),
    hydration: checkbox(formData, "hydration"),
    sleep: checkbox(formData, "sleep"),
    dailySummary: checkbox(formData, "dailySummary"),
    checkin: checkbox(formData, "checkin"),
    stretch: checkbox(formData, "stretch"),
    habits: checkbox(formData, "habits"),
    movement: checkbox(formData, "movement"),
  };
  await saveProfile(user.id, { notificationPrefs: prefs });
  return done("Lembretes atualizados.");
}

export async function sendTestNotification(): Promise<ActionResult> {
  const { user } = await getContext();
  if (!pushAvailable()) return fail("As notificações ainda não foram configuradas no servidor (chaves VAPID).");
  if ((await countSubscriptions(user.id)) === 0) return fail("Ative as notificações neste aparelho primeiro.");
  const key = `pushtest:${user.id}`;
  if (await isRateLimited(key, 5, 10)) return fail("Muitos testes seguidos. Aguarde alguns minutos.");
  await recordAttempt(key, false);
  const result = await sendPush(user.id, { title: "PROJECT 2027", body: "Tudo certo: as notificações estão chegando neste aparelho.", url: "/ajustes#notificacoes", tag: "teste" });
  if (result.sent === 0) return fail("Não foi possível entregar. Desative e ative de novo as notificações neste aparelho.");
  return done(result.sent === 1 ? "Notificação enviada." : `Notificação enviada para ${result.sent} aparelhos.`);
}

/* ------------------------------ Google Agenda ------------------------------ */

export async function updateGooglePrefs(formData: FormData): Promise<ActionResult> {
  const { user } = await getContext();
  if (!(await getGoogleAccount(user.id))) return fail("Conecte o Google Agenda primeiro.");
  const showEvents = checkbox(formData, "showEvents");
  await db.update(googleAccounts).set({ showEvents }).where(eq(googleAccounts.userId, user.id));
  revalidateApp();
  return done(showEvents ? "Eventos do Google aparecerão na agenda." : "Eventos do Google ocultos da agenda.");
}

export async function disconnectGoogleAction(): Promise<ActionResult> {
  const { user } = await getContext();
  await disconnectGoogle(user.id);
  revalidateApp();
  return done("Google Agenda desconectado.");
}

/* ------------------------- Profissional (link das fichas) ------------------------ */

const shareSchema = z.object({
  label: z.string().trim().min(2, { error: "Dê um nome ao link (ex.: nome do personal ou do professor)." }).max(60, { error: "Nome muito longo." }),
  days: z.enum(["7", "30", "90"], { error: "Escolha a validade." }),
});

export async function createShareLink(formData: FormData): Promise<ActionResult<{ token: string }>> {
  const { user } = await getContext();
  const parsed = parse(shareSchema, formToObject(formData));
  if (!parsed.ok) return fail(parsed.error);
  if ((await listActiveShareLinks(user.id)).length >= MAX_ACTIVE_LINKS) return fail(`Você já tem ${MAX_ACTIVE_LINKS} links ativos. Revogue um antes de criar outro.`);
  const token = newShareToken();
  await db.insert(shareLinks).values({
    userId: user.id,
    tokenHash: hashShareToken(token),
    label: parsed.data.label,
    scope: "fichas",
    expiresAt: new Date(Date.now() + Number(parsed.data.days) * 86_400_000),
  });
  revalidateApp();
  return done("Link criado. Copie e envie ao profissional.", { token });
}

export async function revokeShareLink(id: string): Promise<ActionResult> {
  const { user } = await getContext();
  const parsed = parse(zUuid, id);
  if (!parsed.ok) return fail(parsed.error);
  const updated = await db
    .update(shareLinks)
    .set({ revokedAt: new Date() })
    .where(and(eq(shareLinks.id, parsed.data), eq(shareLinks.userId, user.id), isNull(shareLinks.revokedAt)))
    .returning({ id: shareLinks.id });
  if (updated.length === 0) return fail("Link não encontrado.");
  revalidateApp();
  return done("Link revogado. Ele deixou de funcionar.");
}
