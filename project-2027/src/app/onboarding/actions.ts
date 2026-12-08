"use server";

import { count, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { z } from "zod";
import { fail, type ActionResult } from "@/lib/actions";
import { requireUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { habits, profiles, users, workoutPlans } from "@/lib/db/schema";
import { ALLERGEN_LABEL, DIET_LABEL } from "@/lib/nutrition/ingredients";
import { DEFAULT_MEAL_TIMES } from "@/lib/nutrition/slots";
import { DEFAULT_HABITS, DEFAULT_NOTIFICATION_PREFS, DIVE_EVENTS, isValidTimezone } from "@/lib/profile-defaults";
import { importTemplates } from "@/lib/training/service";
import { checkbox, formToObject, splitList, zDate, zIntIn, zOptionalDate, zOptionalText, zTime, zWeekdays } from "@/lib/validation";

const schema = z.object({
  name: z.string().trim().min(2, { error: "Informe seu nome." }).max(60),
  club: zOptionalText(80),
  coachName: zOptionalText(80),
  diveEvents: z.array(z.enum(DIVE_EVENTS.map((e) => e.value) as [string, ...string[]])).max(5),
  prepStartDate: zDate,
  returnDate: zOptionalDate,
  returnLabel: z.string().trim().max(80).optional(),
  wakeTime: zTime,
  sleepTime: zTime,
  gymDays: zWeekdays,
  gymTime: zTime,
  gymDurationMin: zIntIn(20, 240, "Duração do treino"),
  dietaryPattern: z.enum(Object.keys(DIET_LABEL) as [string, ...string[]]),
  allergies: z.array(z.enum(Object.keys(ALLERGEN_LABEL) as [string, ...string[]])).max(10),
  dislikes: z.string().max(600).optional(),
  likes: z.string().max(600).optional(),
  hydrationGoalMl: zIntIn(500, 6000, "Meta de hidratação"),
  timezone: z.string().max(60).optional(),
});

export async function completeOnboarding(formData: FormData): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = schema.safeParse(formToObject(formData, ["diveEvents", "gymDays", "allergies"]));
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Dados inválidos.");
  const data = parsed.data;
  const timezone = data.timezone && isValidTimezone(data.timezone) ? data.timezone : "America/Sao_Paulo";
  if (data.returnDate && data.returnDate < data.prepStartDate) {
    return fail("A data de retorno precisa ser depois do início da preparação.");
  }

  const values = {
    timezone,
    diveEvents: data.diveEvents,
    club: data.club,
    coachName: data.coachName,
    prepStartDate: data.prepStartDate,
    returnDate: data.returnDate,
    returnLabel: data.returnLabel || "Retorno aos treinos na piscina",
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

  await db
    .insert(profiles)
    .values({ userId: user.id, mealTimes: DEFAULT_MEAL_TIMES, notificationPrefs: DEFAULT_NOTIFICATION_PREFS, ...values })
    .onConflictDoUpdate({ target: profiles.userId, set: values });
  await db.update(users).set({ name: data.name }).where(eq(users.id, user.id));

  if (checkbox(formData, "createHabits")) {
    const [row] = await db.select({ total: count() }).from(habits).where(eq(habits.userId, user.id));
    if ((row?.total ?? 0) === 0) {
      await db.insert(habits).values(DEFAULT_HABITS.map((h, i) => ({ userId: user.id, ...h, sortOrder: i })));
    }
  }
  if (checkbox(formData, "importTemplates")) {
    const [row] = await db.select({ total: count() }).from(workoutPlans).where(eq(workoutPlans.userId, user.id));
    if ((row?.total ?? 0) === 0) await importTemplates(user.id, data.gymDays);
  }

  redirect("/hoje");
}
