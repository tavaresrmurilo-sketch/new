"use server";

import { count, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { z } from "zod";
import { waterGoalRange } from "@/lib/hydration";
import { fail, type ActionResult } from "@/lib/actions";
import { requireActionUser } from "@/lib/action-quota";
import { createStarterProfile, parseBody } from "@/lib/auth/signup";
import { minutesToTime, timeToMinutes, zonedNow } from "@/lib/dates";
import { sealFor } from "@/lib/data-crypto";
import { db } from "@/lib/db";
import { habits, profiles, users, workoutPlans } from "@/lib/db/schema";
import { ALLERGEN_LABEL, DIET_LABEL } from "@/lib/nutrition/ingredients";
import { DEFAULT_MEAL_TIMES } from "@/lib/nutrition/slots";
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

export async function completeOnboarding(formData: FormData): Promise<ActionResult> {
  const session = await requireActionUser();
  const parsed = schema.safeParse(formToObject(formData, ["goals", "activities", "gymDays", "allergies"]));
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Dados inválidos.");
  const data = parsed.data;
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

  // Tudo é opcional: sem objetivos ou sem dias de treino, o app só não sugere nem lembra disso.
  const goals = sanitizeGoals(data.goals, age);
  const waterRange = waterGoalRange(age);
  if (data.hydrationGoalMl > waterRange.max) return fail(`Para a sua idade, a meta de água vai até ${waterRange.max} ml por dia.`);

  const values = {
    timezone,
    goals,
    experienceLevel: data.experienceLevel,
    trainingPlace: data.trainingPlace,
    activities: data.activities,
    limitations: sealFor(session.id)(data.limitations),
    gymDays: data.gymDays,
    gymTime: data.gymTime,
    gymDurationMin: data.gymDurationMin,
    wakeTime: data.wakeTime,
    sleepTime: data.sleepTime,
    hydrationGoalMl: data.hydrationGoalMl,
    dietaryPattern: data.dietaryPattern,
    allergies: data.allergies,
    dislikes: splitList(data.dislikes),
    likes: splitList(data.likes),
    onboardedAt: new Date(),
    updatedAt: new Date(),
  };
  const notificationPrefs = {
    ...DEFAULT_NOTIFICATION_PREFS,
    stretchTime: shiftTime(data.sleepTime, -60),
    habitsTime: shiftTime(data.sleepTime, -150),
  };

  // Conta que já usava o app (anterior ao cadastro público): mantém o início da jornada, os
  // horários das refeições e as preferências de notificação já ajustadas.
  const [current] = await db.select({ onboardedAt: profiles.onboardedAt }).from(profiles).where(eq(profiles.userId, session.id)).limit(1);
  const startsNow = !current?.onboardedAt;
  await db
    .insert(profiles)
    .values({ userId: session.id, mealTimes: DEFAULT_MEAL_TIMES, notificationPrefs, returnLabel: "Meu marco", prepStartDate: today, ...values })
    .onConflictDoUpdate({ target: profiles.userId, set: startsNow ? { ...values, prepStartDate: today } : values });
  await db.update(users).set(userUpdate).where(eq(users.id, session.id));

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

  redirect("/hoje");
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
