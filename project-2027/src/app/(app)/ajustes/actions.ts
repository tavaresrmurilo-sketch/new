"use server";

import { and, eq, ne } from "drizzle-orm";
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
import { profiles, sessions, users, type MealTimes } from "@/lib/db/schema";
import { aiConfig } from "@/lib/env";
import { disconnectGoogle } from "@/lib/google";
import { ALLERGEN_LABEL, DIET_LABEL } from "@/lib/nutrition/ingredients";
import { MEAL_SLOTS } from "@/lib/nutrition/slots";
import { DIVE_EVENTS, isValidTimezone } from "@/lib/profile-defaults";
import { checkbox, formToObject, splitList, zDate, zIntIn, zOptionalDate, zOptionalText, zTime, zUuid, zWeekdays } from "@/lib/validation";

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
  club: zOptionalText(80),
  coachName: zOptionalText(80),
  diveEvents: z.array(z.enum(DIVE_EVENTS.map((e) => e.value) as [string, ...string[]])).max(5),
  timezone: z.string().trim().max(60),
});

export async function updateBasics(formData: FormData): Promise<ActionResult> {
  const { user } = await getContext();
  const parsed = parse(basicsSchema, formToObject(formData, ["diveEvents"]));
  if (!parsed.ok) return fail(parsed.error);
  if (!isValidTimezone(parsed.data.timezone)) return fail("Fuso horário inválido.");
  await db.update(users).set({ name: parsed.data.name }).where(eq(users.id, user.id));
  await saveProfile(user.id, { club: parsed.data.club, coachName: parsed.data.coachName, diveEvents: parsed.data.diveEvents, timezone: parsed.data.timezone });
  return done("Perfil atualizado.");
}

/* ------------------------------- Preparação ------------------------------- */

const prepSchema = z.object({
  prepStartDate: zDate,
  returnDate: zOptionalDate,
  returnTime: zTime,
  returnLabel: z.string().trim().min(3, { error: "Dê um nome para a contagem regressiva." }).max(80),
});

export async function updatePreparation(formData: FormData): Promise<ActionResult> {
  const { user } = await getContext();
  const parsed = parse(prepSchema, formToObject(formData));
  if (!parsed.ok) return fail(parsed.error);
  if (parsed.data.returnDate && parsed.data.returnDate <= parsed.data.prepStartDate) return fail("A data de retorno precisa ser depois do início da preparação.");
  await saveProfile(user.id, parsed.data);
  return done("Preparação atualizada.");
}

/* --------------------------------- Rotina --------------------------------- */

const routineSchema = z.object({
  wakeTime: zTime,
  sleepTime: zTime,
  gymDays: zWeekdays,
  gymTime: zTime,
  gymDurationMin: zIntIn(20, 240, "Duração do treino"),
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
  const { user } = await getContext();
  const enabled = checkbox(formData, "aiEnabled");
  await saveProfile(user.id, { aiEnabled: enabled });
  return done(enabled ? "IA ativada no assistente." : "IA desativada: o assistente usará o modo básico.");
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
