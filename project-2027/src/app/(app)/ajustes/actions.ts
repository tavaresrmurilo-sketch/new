"use server";

import { and, eq, isNull } from "drizzle-orm";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { bodyColumns } from "@/lib/health-numbers";
import { waterGoalRange } from "@/lib/hydration";
import { parseTheme, THEME_COOKIE } from "@/lib/theme";
import { EQUIPMENT_OPTIONS, sanitizeEquipment, type EquipmentTag } from "@/lib/training/equipment";
import { done, fail, parse, revalidateApp, type ActionResult } from "@/lib/actions";
import { afterResponse } from "@/lib/after-response";
import { checkAdmin, isAdmin } from "@/lib/admin/auth";
import { hashPassword, passwordProblem } from "@/lib/auth/password";
import { clientIp, takeSlot } from "@/lib/auth/rate-limit";
import { publicUrl, sendFailureMessage, sendGuardianRequest, sendPasswordChangedNotice, sendVerification } from "@/lib/auth/account-email";
import { confirmIdentity } from "@/lib/auth/identity";
import { confirmationKey, discardCode, issueCode, sendProblem } from "@/lib/auth/login-code";
import { destroyAllSessions, destroyOtherSessions, destroySession, endSession, getSession } from "@/lib/auth/session";
import { isDisposableEmail } from "@/lib/auth/disposable-domains";
import { emailAvailable, sendEmail } from "@/lib/email/send";
import { confirmationCodeEmail } from "@/lib/email/templates";
import { isEnabled } from "@/lib/flags";
import { pingAnthropic } from "@/lib/ai/anthropic";
import { assistantMode } from "@/lib/ai/engine";
import { pingOpenAi } from "@/lib/ai/openai";
import { PENDING_DELETION } from "@/lib/family/rules";
import { familyGate, hasRequestedDeletion, inviteGuardian } from "@/lib/family/service";
import { parseBody } from "@/lib/auth/signup";
import { getActionContext } from "@/lib/context";
import { sealFor } from "@/lib/data-crypto";
import { db } from "@/lib/db";
import { googleAccounts, notifications, oauthAccounts, profiles, shareLinks, users, type MealTimes, type NotificationPrefs } from "@/lib/db/schema";
import { aiConfig } from "@/lib/env";
import { disconnectGoogle, getGoogleAccount } from "@/lib/google";
import { ALLERGEN_LABEL, DIET_LABEL } from "@/lib/nutrition/ingredients";
import { followWorkoutInForm, MEAL_SLOTS } from "@/lib/nutrition/slots";
import { DEFAULT_NOTIFICATION_PREFS, isValidTimezone } from "@/lib/profile-defaults";
import { ACTIVITIES, ADULT_AGE, ageOn, isLevel, isPlace, sanitizeGoals } from "@/lib/profile-options";
import { redeemCoupon, startTrial } from "@/lib/monetization";
import { notify } from "@/lib/notifications";
import { SUMMARY_ITEMS } from "@/lib/notification-categories";
import { countSubscriptions, pushAvailable } from "@/lib/push";
import { hashShareToken, listActiveShareLinks, MAX_ACTIVE_LINKS, newShareToken } from "@/lib/share-links";
import { zonedNow } from "@/lib/dates";
import { checkbox, formToObject, splitList, zEmail, zIntIn, zOptionalDate, zOptionalText, zTime, zUuid, zWeekdays } from "@/lib/validation";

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
  const { user } = await getActionContext();
  const parsed = parse(basicsSchema, formToObject(formData));
  if (!parsed.ok) return fail(parsed.error);
  if (!isValidTimezone(parsed.data.timezone)) return fail("Fuso horário inválido.");
  const body = parseBody(formData.get("weightKg"), formData.get("heightCm"));
  if ("error" in body) return fail(body.error);
  await db.update(users).set({ name: parsed.data.name }).where(eq(users.id, user.id));
  await saveProfile(user.id, { timezone: parsed.data.timezone, ...bodyColumns(user.id, body) });
  return done("Perfil atualizado.");
}

/* -------------------------------- Objetivos -------------------------------- */

const goalsSchema = z.object({
  goals: z.array(z.string().max(40)).max(10),
  experienceLevel: z.string().refine(isLevel, { error: "Escolha seu nível de experiência." }),
  trainingPlace: z.string().refine(isPlace, { error: "Escolha onde você treina." }),
  activities: z.array(z.enum(ACTIVITIES.map((a) => a.value) as [string, ...string[]])).max(12),
  equipment: z.array(z.enum(EQUIPMENT_OPTIONS.map((e) => e.value) as [EquipmentTag, ...EquipmentTag[]])).max(EQUIPMENT_OPTIONS.length).optional().default([]),
  limitations: zOptionalText(300),
});

export async function updateGoals(formData: FormData): Promise<ActionResult> {
  const { user, today } = await getActionContext();
  const parsed = parse(goalsSchema, formToObject(formData, ["goals", "activities", "equipment"]));
  if (!parsed.ok) return fail(parsed.error);
  const [account] = await db.select({ birthDate: users.birthDate }).from(users).where(eq(users.id, user.id)).limit(1);
  const goals = sanitizeGoals(parsed.data.goals, ageOn(account?.birthDate, today));
  if (goals.length === 0) return fail("Escolha pelo menos um objetivo (até 3).");
  await saveProfile(user.id, {
    goals,
    experienceLevel: parsed.data.experienceLevel,
    trainingPlace: parsed.data.trainingPlace,
    activities: parsed.data.activities,
    equipment: sanitizeEquipment(parsed.data.equipment),
    limitations: sealFor(user.id)(parsed.data.limitations),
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
  const { user, today } = await getActionContext();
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
  const { user, profile } = await getActionContext();
  const parsed = parse(routineSchema, formToObject(formData, ["gymDays"]));
  if (!parsed.ok) return fail(parsed.error);
  const mealTimes = {} as MealTimes;
  for (const slot of MEAL_SLOTS) {
    const time = parse(zTime, formData.get(`meal_${slot}`));
    if (!time.ok) return fail("Confira os horários das refeições.");
    mealTimes[slot] = { time: time.data, enabled: checkbox(formData, `meal_${slot}_on`) };
  }
  if (!Object.values(mealTimes).some((m) => m.enabled)) return fail("Deixe pelo menos uma refeição ativa.");
  await saveProfile(user.id, { ...parsed.data, mealTimes: followWorkoutInForm(mealTimes, profile, parsed.data) });
  return done("Rotina atualizada.");
}

/* ------------------------------- Alimentação ------------------------------ */

const foodSchema = z.object({
  dietaryPattern: z.enum(Object.keys(DIET_LABEL) as [string, ...string[]]),
  allergies: z.array(z.enum(Object.keys(ALLERGEN_LABEL) as [string, ...string[]])).max(12),
  dislikes: z.string().max(1600).optional(),
  likes: z.string().max(1600).optional(),
  hydrationGoalMl: zIntIn(1000, 4000, "Meta de hidratação"),
});

export async function updateFood(formData: FormData): Promise<ActionResult> {
  const { user, age } = await getActionContext();
  const parsed = parse(foodSchema, formToObject(formData, ["allergies"]));
  if (!parsed.ok) return fail(parsed.error);
  const range = waterGoalRange(age);
  if (parsed.data.hydrationGoalMl > range.max) return fail(`Para a sua idade, a meta de água vai até ${range.max} ml por dia.`);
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
  current: z.string().max(128).optional().default(""),
  next: z.string().max(128),
  confirm: z.string().max(128),
  identityCode: z.string().max(20).optional().default(""),
});

/** Conta sem senha e login antigo: envia ao e-mail da conta o código que confirma quem está pedindo. */
export async function sendConfirmationCode(): Promise<ActionResult> {
  const session = await getSession();
  if (!session) redirect("/entrar");
  if (session.user.passwordSet) return fail("Confirme com a sua senha.");
  if (!emailAvailable()) return fail("O envio de e-mails não está disponível no momento. Saia, entre de novo e volte aqui.");
  const issued = await issueCode(confirmationKey(session.user.id), await clientIp());
  if (!issued.ok) return fail(sendProblem(issued));
  const sent = await sendEmail({ kind: "codigo", to: session.user.email, ...confirmationCodeEmail(issued.code, publicUrl("/ajustes#seguranca")) });
  if (!sent.ok) {
    await discardCode(issued.id);
    return fail(sendFailureMessage(sent));
  }
  return done("Enviamos um código para o seu e-mail. Ele vale por 10 minutos.");
}

export async function changePassword(formData: FormData): Promise<ActionResult> {
  const session = await getSession();
  if (!session) redirect("/entrar");
  const parsed = parse(passwordSchema, formToObject(formData));
  if (!parsed.ok) return fail(parsed.error);
  // Primeiro o que não depende de provar nada: um erro de digitação não gasta o código do e-mail.
  const problem = passwordProblem(parsed.data.next);
  if (problem) return fail(problem);
  if (parsed.data.next !== parsed.data.confirm) return fail("A confirmação não confere com a nova senha.");
  if (session.user.passwordSet && parsed.data.next === parsed.data.current) return fail("A nova senha precisa ser diferente da atual.");
  const identity = await confirmIdentity(session, { password: parsed.data.current, code: parsed.data.identityCode });
  if (!identity.ok) return fail(identity.error);
  await db
    .update(users)
    .set({ passwordHash: await hashPassword(parsed.data.next), passwordSet: true, passwordChangedAt: new Date() })
    .where(eq(users.id, session.user.id));
  const ended = await destroyOtherSessions(session.user.id, session.sessionId);
  if (emailAvailable()) afterResponse("senha-alterada", () => sendPasswordChangedNotice(session.user));
  revalidateApp();
  return done(ended > 0 ? `Senha alterada. ${ended} ${ended === 1 ? "outro aparelho foi desconectado" : "outros aparelhos foram desconectados"}.` : "Senha alterada.");
}

export async function revokeSession(id: string): Promise<ActionResult> {
  const session = await getSession();
  if (!session) redirect("/entrar");
  const parsed = parse(zUuid, id);
  if (!parsed.ok) return fail(parsed.error);
  if (parsed.data === session.sessionId) return fail("Para sair deste aparelho, use “Sair”.");
  await endSession(session.user.id, parsed.data);
  revalidateApp();
  return done("Aparelho desconectado.");
}

/** Encerra a sessão em todos os aparelhos, inclusive neste. */
export async function logoutEverywhere(): Promise<void> {
  const session = await getSession();
  if (!session) redirect("/entrar");
  await destroyAllSessions(session.user.id);
  redirect("/entrar");
}

export async function unlinkGoogleLogin(): Promise<ActionResult> {
  const session = await getSession();
  if (!session) redirect("/entrar");
  if (!session.user.passwordSet && !emailAvailable()) return fail("Crie uma senha antes de desvincular o Google, para não perder o acesso à conta.");
  await db.delete(oauthAccounts).where(and(eq(oauthAccounts.userId, session.user.id), eq(oauthAccounts.provider, "google")));
  revalidateApp();
  return done(session.user.passwordSet ? "Conta Google desvinculada. Entre com e-mail e senha." : "Conta Google desvinculada. Entre com o código enviado ao seu e-mail.");
}

/* ----------------------------- E-mail e responsável ---------------------------- */

export async function resendVerificationEmail(): Promise<ActionResult> {
  const session = await getSession();
  if (!session) redirect("/entrar");
  if (!emailAvailable()) return fail("O envio de e-mails não está disponível no momento.");
  if (session.user.emailVerified) return done("Seu e-mail já está confirmado.");
  const result = await sendVerification({ id: session.user.id, email: session.user.email, name: session.user.name });
  if (!result.ok) {
    return fail(result.reason === "rate_limited" ? "Você já pediu vários links. Aguarde uma hora e tente de novo." : sendFailureMessage(result));
  }
  return done("Link enviado. Confira seu e-mail (e a caixa de spam).");
}

const guardianEmailSchema = z.object({ guardianEmail: z.string().trim().max(200).optional() });

/** Reenvia (ou corrige o destino de) o pedido de autorização ao responsável. */
export async function resendGuardianEmail(formData: FormData): Promise<ActionResult> {
  const session = await getSession();
  if (!session) redirect("/entrar");
  if (!emailAvailable()) return fail("O envio de e-mails não está disponível no momento.");
  const [account] = await db
    .select({ birthDate: users.birthDate, guardianEmail: users.guardianEmail, guardianConfirmedAt: users.guardianConfirmedAt })
    .from(users)
    .where(eq(users.id, session.user.id))
    .limit(1);
  const age = ageOn(account?.birthDate, zonedNow("America/Sao_Paulo").date);
  if (!account || age === null || age >= ADULT_AGE) return fail("A autorização do responsável é só para menores de 18 anos.");
  if (account.guardianConfirmedAt) return done("A autorização do responsável já foi confirmada.");
  const parsed = parse(guardianEmailSchema, formToObject(formData));
  if (!parsed.ok) return fail(parsed.error);
  let target = account.guardianEmail;
  if (parsed.data.guardianEmail) {
    const email = zEmail.safeParse(parsed.data.guardianEmail);
    if (!email.success) return fail("Informe um e-mail válido do responsável.");
    if (email.data === session.user.email) return fail("O e-mail do responsável precisa ser diferente do seu.");
    if (isDisposableEmail(email.data)) return fail("Use um e-mail válido do responsável. E-mails temporários não são aceitos.");
    target = email.data;
    await db.update(users).set({ guardianEmail: target }).where(eq(users.id, session.user.id));
  }
  if (!target) return fail("Informe o e-mail do seu pai, mãe ou responsável.");
  const result = await sendGuardianRequest({ id: session.user.id, name: session.user.name }, target);
  revalidateApp();
  if (!result.ok) {
    return fail(result.reason === "rate_limited" ? "Muitos envios para este e-mail. Aguarde uma hora." : sendFailureMessage(result));
  }
  return done("Pedido enviado ao responsável.");
}

/** O adolescente convida o responsável (e-mail informado no cadastro) para o painel da família. */
export async function inviteGuardianToPanel(): Promise<ActionResult> {
  const session = await getSession();
  if (!session) redirect("/entrar");
  if (!emailAvailable()) return fail("O envio de e-mails não está disponível no momento.");
  const result = await inviteGuardian({ id: session.user.id, name: session.user.name });
  if (!result.ok) return fail(result.error);
  revalidatePath("/ajustes");
  return done(`Convite enviado para ${result.data.to}. O link vale por 7 dias.`);
}

export async function revokeOtherSessions(): Promise<ActionResult> {
  const session = await getSession();
  if (!session) redirect("/entrar");
  const ended = await destroyOtherSessions(session.user.id, session.sessionId);
  revalidateApp();
  return done(ended > 0 ? `${ended} ${ended === 1 ? "aparelho desconectado" : "aparelhos desconectados"}.` : "Nenhum outro aparelho conectado.");
}

/* ---------------------------------- Conta --------------------------------- */

/** Vale para qualquer conta, inclusive a de responsável (os vínculos acabam junto; as contas dos adolescentes continuam). */
export async function deleteAccount(formData: FormData): Promise<ActionResult> {
  const session = await getSession();
  if (!session) redirect("/entrar");
  const { user } = session;
  const confirmation = String(formData.get("confirmation") ?? "").trim().toUpperCase();
  if (confirmation !== "EXCLUIR") return fail("Digite EXCLUIR para confirmar.");
  // Conta sem senha: digitar o e-mail evita excluir a conta errada; quem pede se confirma logo abaixo.
  if (!user.passwordSet && String(formData.get("email") ?? "").trim().toLowerCase() !== user.email) return fail("Digite o e-mail da conta para confirmar.");
  if ((await isAdmin(user.id)) && !(await checkAdmin({ recente: true })).ok) {
    return fail("Esta conta administra o app. Abra a Administração, confirme a sua identidade e volte aqui em até 10 minutos.");
  }
  if (await hasRequestedDeletion(user.id)) return fail(`${PENDING_DELETION} excluir a sua conta.`);
  const identity = await confirmIdentity(session, { password: formData.get("password"), code: formData.get("identityCode") });
  if (!identity.ok) return fail(identity.error);
  // Revoga o acesso ao Google Agenda antes de apagar (se estiver conectado).
  await disconnectGoogle(user.id).catch(() => {});
  // Todas as tabelas do usuário usam ON DELETE CASCADE. A sessão só é encerrada depois: se algo
  // falhar, a pessoa continua com acesso e vê o erro, em vez de sair com a conta ainda existindo.
  await db.delete(users).where(eq(users.id, user.id));
  await destroySession();
  redirect("/entrar?conta=excluida");
}

/* -------------------------------- Assistente ------------------------------- */

export async function updateAssistant(formData: FormData): Promise<ActionResult> {
  const { user, profile, today } = await getActionContext();
  const enabled = checkbox(formData, "aiEnabled");
  if (!enabled) {
    // Desativar também retira o consentimento: para voltar, a pessoa consente de novo.
    await saveProfile(user.id, { aiEnabled: false, aiConsentAt: null, aiConsentProvider: null });
    return done("IA desativada: o assistente usará o modo básico.");
  }
  const [account] = await db.select({ birthDate: users.birthDate }).from(users).where(eq(users.id, user.id)).limit(1);
  const age = ageOn(account?.birthDate, today);
  if (age === null || age < ADULT_AGE) return fail("O assistente com IA está disponível a partir de 18 anos. O modo básico continua ativo.");
  const config = aiConfig();
  if (!config) return fail("Nenhum provedor de IA configurado no servidor. O modo básico continua ativo.");
  if (!(await isEnabled("ia_externa"))) return fail("A IA externa ainda não foi liberada. O modo básico continua ativo.");
  // O consentimento vale para o provedor informado: com outro provedor, a pessoa consente de novo.
  const consentValid = Boolean(profile.aiConsentAt) && profile.aiConsentProvider === config.provider;
  if (!consentValid && !checkbox(formData, "aiConsent")) {
    return fail("Para ativar a IA, confirme que leu e concorda com o envio dos dados descritos.");
  }
  await saveProfile(user.id, { aiEnabled: true, aiConsentAt: consentValid ? profile.aiConsentAt : new Date(), aiConsentProvider: config.provider });
  return done("IA ativada no assistente.");
}

export async function testAiConnection(): Promise<ActionResult> {
  const { user, profile, age } = await getActionContext();
  const config = aiConfig();
  if (!config) return fail("Nenhuma chave de IA configurada no servidor.");
  if ((await assistantMode(profile, age)).mode !== "ia") return fail("A IA não está ativa para esta conta.");
  if (!(await takeSlot(`aitest:${user.id}`, 5, 10))) return fail("Muitos testes seguidos. Aguarde alguns minutos.");
  const result = config.provider === "anthropic" ? await pingAnthropic(config) : await pingOpenAi(config, user.id);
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
  quietStart: zTime,
  quietEnd: zTime,
  maxPerDay: zIntIn(0, 20, "Máximo de lembretes por dia"),
  // Vazio = 5 minutos depois de acordar.
  summaryTime: z.union([z.literal(""), zTime]).optional().default(""),
});

export async function updateNotificationPrefs(formData: FormData): Promise<ActionResult> {
  const { user } = await getActionContext();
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
    quietHours: checkbox(formData, "quietHours"),
    weeklyReview: checkbox(formData, "weeklyReview"),
    recovery: checkbox(formData, "recovery"),
    summaryItems: SUMMARY_ITEMS.map((i) => i.key).filter((k) => formData.getAll("summaryItems").includes(k)),
    invites: checkbox(formData, "invites"),
    announcements: checkbox(formData, "announcements"),
    support: checkbox(formData, "support"),
  };
  if (prefs.dailySummary && prefs.summaryItems?.length === 0) return fail("Escolha pelo menos um item para o resumo do dia (ou desligue o resumo).");
  if (prefs.quietHours && prefs.quietStart === prefs.quietEnd) return fail("O horário silencioso precisa ter início e fim diferentes.");
  await saveProfile(user.id, { notificationPrefs: prefs });
  return done("Notificações atualizadas.");
}

export async function sendTestNotification(): Promise<ActionResult> {
  const { user } = await getActionContext();
  if (!pushAvailable()) return fail("As notificações ainda não foram configuradas no servidor (chaves VAPID).");
  if ((await countSubscriptions(user.id)) === 0) return fail("Ative as notificações neste aparelho primeiro.");
  if (!(await takeSlot(`pushtest:${user.id}`, 5, 10))) return fail("Muitos testes seguidos. Aguarde alguns minutos.");
  // Também entra na central de notificações (o teste anterior ainda não lido é substituído).
  const result = await notify(
    user.id,
    { category: "sistema", title: "PROJECT 2027", body: "Tudo certo: as notificações estão chegando neste aparelho.", url: "/ajustes#notificacoes", tag: "teste", dedupeKey: `teste:${Date.now()}` },
    { push: true },
  );
  if (result.sent === 0) {
    if (result.id) await db.delete(notifications).where(and(eq(notifications.id, result.id), eq(notifications.userId, user.id)));
    return fail("Não foi possível entregar. Desative e ative de novo as notificações neste aparelho.");
  }
  revalidateApp();
  return done(result.sent === 1 ? "Notificação enviada." : `Notificação enviada para ${result.sent} aparelhos.`);
}

/* ------------------------------ Google Agenda ------------------------------ */

export async function updateGooglePrefs(formData: FormData): Promise<ActionResult> {
  const { user } = await getActionContext();
  if (!(await getGoogleAccount(user.id))) return fail("Conecte o Google Agenda primeiro.");
  const showEvents = checkbox(formData, "showEvents");
  await db.update(googleAccounts).set({ showEvents }).where(eq(googleAccounts.userId, user.id));
  revalidateApp();
  return done(showEvents ? "Eventos do Google aparecerão na agenda." : "Eventos do Google ocultos da agenda.");
}

export async function disconnectGoogleAction(): Promise<ActionResult> {
  const { user } = await getActionContext();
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
  const { user } = await getActionContext();
  if (!(await isEnabled("link_profissional"))) return fail("O link do profissional está temporariamente desativado.");
  // Menores: compartilhar com profissionais depende da permissão do responsável (painel da família).
  const allowed = await familyGate(user.id, "profissionais");
  if (!allowed.ok) return fail(allowed.error);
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
  const { user } = await getActionContext();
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

/* -------------------------------- Aparência -------------------------------- */

/** Tema claro, escuro ou automático (guardado num cookie do aparelho; aplicado já no servidor). */
export async function setThemeAction(formData: FormData): Promise<ActionResult> {
  await getActionContext();
  const theme = parseTheme(String(formData.get("theme") ?? ""));
  (await cookies()).set(THEME_COOKIE, theme, { path: "/", maxAge: 400 * 86_400, sameSite: "lax", httpOnly: true, secure: process.env.NODE_ENV === "production" });
  revalidatePath("/", "layout");
  return done(theme === "claro" ? "Tema claro ativado." : theme === "auto" ? "O tema agora segue o aparelho." : "Tema escuro ativado.");
}

/* --------------------------- Plano (sem cobrança) --------------------------- */

export async function startPremiumTrial(): Promise<ActionResult> {
  const { user } = await getActionContext();
  const result = await startTrial(user.id);
  if (!result.ok) return fail(result.error);
  revalidateApp();
  return done(`Teste do Premium ativo até ${result.data.until.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}. Sem cobrança: depois volta sozinho para o Free.`);
}

export async function redeemCouponAction(formData: FormData): Promise<ActionResult> {
  const { user } = await getActionContext();
  // Contra tentativas em série de adivinhar códigos.
  if (!(await takeSlot(`cupom:${user.id}`, 10, 60))) return fail("Muitas tentativas. Aguarde alguns minutos.");
  const result = await redeemCoupon(user.id, formData.get("code"));
  if (!result.ok) return fail(result.error);
  revalidateApp();
  return done(
    result.data.until
      ? `Cupom aplicado: Premium até ${result.data.until.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })} (sem cobrança).`
      : "Cupom aplicado: seu Premium continua sem prazo.",
  );
}
