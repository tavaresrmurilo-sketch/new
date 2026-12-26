"use server";

import { count, eq, sql } from "drizzle-orm";
import { redirect } from "next/navigation";
import { z } from "zod";
import { waterGoalRange } from "@/lib/hydration";
import { done, fail, revalidateApp, type ActionResult } from "@/lib/actions";
import { requireActionUser } from "@/lib/action-quota";
import { getProfile, needsOnboarding } from "@/lib/auth/session";
import { createStarterProfile, parseBody } from "@/lib/auth/signup";
import { minutesToTime, timeToMinutes, zonedNow } from "@/lib/dates";
import { sealFor } from "@/lib/data-crypto";
import { db } from "@/lib/db";
import { habits, profiles, users, workoutPlans, type Profile } from "@/lib/db/schema";
import { ALLERGEN_LABEL, DIET_LABEL } from "@/lib/nutrition/ingredients";
import { DEFAULT_MEAL_TIMES, followWorkout } from "@/lib/nutrition/slots";
import { DEFAULT_NOTIFICATION_PREFS, isValidTimezone } from "@/lib/profile-defaults";
import { ACTIVITIES, ADULT_AGE, ageOn, birthDateProblem, isLevel, isPlace, sanitizeGoals, starterHabits } from "@/lib/profile-options";
import { importTemplateSet } from "@/lib/training/service";
import { templateSetFor } from "@/lib/training/templates";
import { checkbox, formToObject, splitList, zIntIn, zOptionalText, zTime, zWeekdays } from "@/lib/validation";

const schema = z.object({
  name: z.string().trim().min(2, { error: "Informe seu nome." }).max(60),
  birthDate: z.string().trim().max(10).optional(),
  goals: z.array(z.string().max(40)).max(10),
  experienceLevel: z.string().refine(isLevel, { error: "Escolha seu nível de experiência." }),
  trainingPlace: z.string().refine(isPlace, { error: "Escolha onde você vai treinar." }),
  activities: z.array(z.enum(ACTIVITIES.map((a) => a.value) as [string, ...string[]])).max(12),
  limitations: zOptionalText(300),
  wakeTime: zTime,
  sleepTime: zTime,
  gymDays: zWeekdays,
  gymTime: zTime,
  gymDurationMin: zIntIn(10, 240, "Duração do treino"),
  dietaryPattern: z.enum(Object.keys(DIET_LABEL) as [string, ...string[]]),
  allergies: z.array(z.enum(Object.keys(ALLERGEN_LABEL) as [string, ...string[]])).max(10),
  dislikes: z.string().max(1600).optional(),
  likes: z.string().max(1600).optional(),
  hydrationGoalMl: zIntIn(1000, 4000, "Meta de hidratação"),
  timezone: z.string().max(60).optional(),
});

/** Horário relativo a outro, dentro do mesmo dia (ex.: alongar 1 h antes de dormir). */
function shiftTime(time: string, minutes: number): string {
  const m = Math.min(23 * 60 + 30, Math.max(5 * 60, timeToMinutes(time) + minutes));
  return minutesToTime(m);
}

type Answers = z.infer<typeof schema>;

function readAnswers(formData: FormData): { data: Answers } | { error: string } {
  const parsed = schema.safeParse(formToObject(formData, ["goals", "activities", "gymDays", "allergies"]));
  return parsed.success ? { data: parsed.data } : { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
}

/** Colunas do perfil a partir das respostas. Tudo é opcional: sem objetivos ou sem dias de treino, o app só não sugere nem lembra disso. */
function profileValues(userId: string, data: Answers, age: number | null, before: Pick<Profile, "mealTimes" | "gymTime" | "gymDurationMin"> | null): { goals: ReturnType<typeof sanitizeGoals>; values: Partial<typeof profiles.$inferInsert> & Pick<Profile, "mealTimes"> } | { error: string } {
  const goals = sanitizeGoals(data.goals, age);
  const waterRange = waterGoalRange(age);
  if (data.hydrationGoalMl > waterRange.max) return { error: `Para a sua idade, a meta de água vai até ${waterRange.max} ml por dia.` };
  return {
    goals,
    values: {
      goals,
      experienceLevel: data.experienceLevel,
      trainingPlace: data.trainingPlace,
      activities: data.activities,
      limitations: sealFor(userId)(data.limitations),
      gymDays: data.gymDays,
      gymTime: data.gymTime,
      gymDurationMin: data.gymDurationMin,
      mealTimes: followWorkout(before?.mealTimes ?? DEFAULT_MEAL_TIMES, before ?? data, data),
      wakeTime: data.wakeTime,
      sleepTime: data.sleepTime,
      hydrationGoalMl: data.hydrationGoalMl,
      dietaryPattern: data.dietaryPattern,
      allergies: data.allergies,
      dislikes: splitList(data.dislikes),
      likes: splitList(data.likes),
      updatedAt: new Date(),
    },
  };
}

/**
 * Guarda as respostas até aqui, sem terminar: a cada "Continuar" e no "Salvar e sair" (sair=1). Só
 * para quem já concluiu o cadastro: data de nascimento, aceites e a ciência do responsável não têm
 * atalho por aqui.
 */
export async function saveOnboardingProgress(formData: FormData): Promise<ActionResult> {
  const session = await requireActionUser();
  if (session.kind === "responsavel") redirect("/familia");
  const profile = await getProfile(session.id);
  if (!profile || needsOnboarding(session, profile)) return fail("Conclua primeiro a configuração inicial.");
  const age = ageOn(session.birthDate, zonedNow(profile.timezone).date);
  if (age === null || age < ADULT_AGE) {
    const [account] = await db.select({ guardianConsentAt: users.guardianConsentAt }).from(users).where(eq(users.id, session.id)).limit(1);
    if (!account?.guardianConsentAt) return fail("Menores de 18 anos precisam confirmar a ciência do responsável legal.");
  }
  const read = readAnswers(formData);
  if ("error" in read) return fail(read.error);
  const answers = profileValues(session.id, read.data, age, profile);
  if ("error" in answers) return fail(answers.error);
  await db.update(profiles).set(answers.values).where(eq(profiles.userId, session.id));
  if (read.data.name !== session.name) await db.update(users).set({ name: read.data.name }).where(eq(users.id, session.id));
  if (!checkbox(formData, "sair")) return done();
  revalidateApp();
  redirect("/hoje?personalizado=parte");
}

export async function completeOnboarding(formData: FormData): Promise<ActionResult> {
  const session = await requireActionUser();
  if (session.kind === "responsavel") redirect("/familia");
  const read = readAnswers(formData);
  if ("error" in read) return fail(read.error);
  const data = read.data;
  const timezone = data.timezone && isValidTimezone(data.timezone) ? data.timezone : "America/Sao_Paulo";
  const today = zonedNow(timezone).date;

  const [account] = await db
    .select({ birthDate: users.birthDate, termsAcceptedAt: users.termsAcceptedAt, healthConsentAt: users.healthConsentAt, guardianConsentAt: users.guardianConsentAt })
    .from(users)
    .where(eq(users.id, session.id))
    .limit(1);
  if (!account) return fail("Conta não encontrada.");

  // Contas criadas antes do cadastro público podem não ter data de nascimento ou aceites.
  const userUpdate: Partial<typeof users.$inferInsert> = { name: data.name };
  let birthDate = account.birthDate;
  if (!birthDate) {
    const problem = birthDateProblem(data.birthDate ?? "", today);
    if (problem) return fail(problem);
    birthDate = data.birthDate!;
    userUpdate.birthDate = birthDate;
  }
  const age = ageOn(birthDate, today);
  if (age !== null && age < ADULT_AGE && !account.guardianConsentAt) {
    if (!checkbox(formData, "guardianConsent")) return fail("Menores de 18 anos precisam confirmar a ciência do responsável legal.");
    userUpdate.guardianConsentAt = new Date();
  }
  if (!account.termsAcceptedAt || !account.healthConsentAt) {
    if (!checkbox(formData, "acceptTerms") || !checkbox(formData, "healthConsent")) {
      return fail("Aceite os Termos, a Política de Privacidade e o uso dos dados de saúde para continuar.");
    }
    userUpdate.termsAcceptedAt = account.termsAcceptedAt ?? new Date();
    userUpdate.healthConsentAt = account.healthConsentAt ?? new Date();
  }

  const [current] = await db
    .select({ onboardedAt: profiles.onboardedAt, mealTimes: profiles.mealTimes, gymTime: profiles.gymTime, gymDurationMin: profiles.gymDurationMin })
    .from(profiles)
    .where(eq(profiles.userId, session.id))
    .limit(1);
  const answers = profileValues(session.id, data, age, current ?? null);
  if ("error" in answers) return fail(answers.error);
  const goals = answers.goals;
  const values = { ...answers.values, timezone, onboardedAt: new Date() };
  const notificationPrefs = {
    ...DEFAULT_NOTIFICATION_PREFS,
    stretchTime: shiftTime(data.sleepTime, -60),
    habitsTime: shiftTime(data.sleepTime, -150),
  };

  // Conta que já usava o app (anterior ao cadastro público): mantém o início da jornada, os
  // horários de refeição que a pessoa escolheu e as preferências de notificação já ajustadas.
  const startsNow = !current?.onboardedAt;
  await db
    .insert(profiles)
    .values({ userId: session.id, notificationPrefs, returnLabel: "Meu marco", prepStartDate: today, ...values })
    .onConflictDoUpdate({ target: profiles.userId, set: startsNow ? { ...values, prepStartDate: today } : values });
  await db.update(users).set(userUpdate).where(eq(users.id, session.id));
  await db
    .update(profiles)
    .set({ uiPrefs: sql`${profiles.uiPrefs} || ${JSON.stringify({ personalizedAt: new Date().toISOString() })}::jsonb` })
    .where(eq(profiles.userId, session.id));

  if (checkbox(formData, "createHabits")) {
    const [row] = await db.select({ total: count() }).from(habits).where(eq(habits.userId, session.id));
    if ((row?.total ?? 0) === 0) {
      await db.insert(habits).values(starterHabits(goals).map((h, i) => ({ userId: session.id, ...h, sortOrder: i })));
    }
  }
  if (checkbox(formData, "importTemplates")) {
    const [row] = await db.select({ total: count() }).from(workoutPlans).where(eq(workoutPlans.userId, session.id));
    if ((row?.total ?? 0) === 0) await importTemplateSet(session.id, templateSetFor(data.trainingPlace, data.experienceLevel), data.gymDays);
  }

  revalidateApp();
  redirect("/hoje?personalizado=1");
}

/**
 * Configuração rápida (contas sem os dados mínimos): data de nascimento, aceites e, se quiser,
 * peso e altura. Nada de objetivos, dietas ou treinos obrigatórios.
 */
export async function completeQuickSetup(formData: FormData): Promise<ActionResult> {
  const session = await requireActionUser();
  if (session.kind === "responsavel") redirect("/familia");
  const rawTz = formData.get("timezone");
  const timezone = typeof rawTz === "string" && isValidTimezone(rawTz) ? rawTz : "America/Sao_Paulo";
  const today = zonedNow(timezone).date;
  const [account] = await db
    .select({ birthDate: users.birthDate, termsAcceptedAt: users.termsAcceptedAt, healthConsentAt: users.healthConsentAt, guardianConsentAt: users.guardianConsentAt })
    .from(users)
    .where(eq(users.id, session.id))
    .limit(1);
  if (!account) return fail("Conta não encontrada.");
  const userUpdate: Partial<typeof users.$inferInsert> = {};
  let birthDate = account.birthDate;
  if (!birthDate) {
    const raw = String(formData.get("birthDate") ?? "").trim().slice(0, 10);
    const problem = birthDateProblem(raw, today);
    if (problem) return fail(problem);
    birthDate = raw;
    userUpdate.birthDate = raw;
  }
  const age = ageOn(birthDate, today);
  if (age !== null && age < ADULT_AGE && !account.guardianConsentAt) {
    if (!checkbox(formData, "guardianConsent")) return fail("Menores de 18 anos precisam confirmar a ciência do responsável legal.");
    userUpdate.guardianConsentAt = new Date();
  }
  if (!account.termsAcceptedAt || !account.healthConsentAt) {
    if (!checkbox(formData, "acceptTerms") || !checkbox(formData, "healthConsent")) {
      return fail("Aceite os Termos, a Política de Privacidade e o uso dos dados de saúde para continuar.");
    }
    userUpdate.termsAcceptedAt = account.termsAcceptedAt ?? new Date();
    userUpdate.healthConsentAt = account.healthConsentAt ?? new Date();
  }
  const body = parseBody(formData.get("weightKg"), formData.get("heightCm"));
  if ("error" in body) return fail(body.error);
  if (Object.keys(userUpdate).length > 0) await db.update(users).set(userUpdate).where(eq(users.id, session.id));
  await createStarterProfile(session.id, { birthDate, timezone, body });
  redirect("/hoje?bemvindo=1");
}
