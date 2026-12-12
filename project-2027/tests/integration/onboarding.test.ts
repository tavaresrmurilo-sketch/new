import { asc, eq, inArray } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { completeOnboarding } from "@/app/onboarding/actions";
import { db } from "@/lib/db";
import { exercises, habits, profiles, users, workoutPlanExercises, workoutPlans } from "@/lib/db/schema";
import { assignWeekdays, templateSetFor, TEMPLATE_BY_KEY } from "@/lib/training/templates";
import { starterHabits } from "@/lib/profile-options";
import { actAs, birthDateForAge, createUser, expectRedirect, onboardingForm, register, signOut, today } from "./helpers";

async function profileOf(userId: string) {
  const [row] = await db.select().from(profiles).where(eq(profiles.userId, userId));
  return row!;
}

async function plansOf(userId: string) {
  return db.select().from(workoutPlans).where(eq(workoutPlans.userId, userId)).orderBy(asc(workoutPlans.sortOrder));
}

describe("configuração inicial personalizada", () => {
  it("adulto: guarda objetivos, rotina e preferências; cria hábitos e planos do nível e local escolhidos", async () => {
    const user = await createUser({
      onboarding: {
        goals: ["perder_peso", "ganhar_massa", "sono"],
        experienceLevel: "intermediario",
        trainingPlace: "academia",
        gymDays: ["1", "3", "5"],
        gymTime: "19:00",
        sleepTime: "23:00",
        wakeTime: "06:30",
        dietaryPattern: "vegetariano",
        allergies: ["amendoim"],
        dislikes: "jiló, quiabo",
        hydrationGoalMl: "2500",
        limitations: "Dor leve no joelho direito",
      },
    });
    const p = await profileOf(user.id);
    expect(p.onboardedAt).toBeInstanceOf(Date);
    expect(p.goals).toEqual(["perder_peso", "ganhar_massa", "sono"]);
    expect(p).toMatchObject({
      experienceLevel: "intermediario",
      trainingPlace: "academia",
      gymDays: [1, 3, 5],
      gymTime: "19:00",
      wakeTime: "06:30",
      sleepTime: "23:00",
      dietaryPattern: "vegetariano",
      allergies: ["amendoim"],
      dislikes: ["jiló", "quiabo"],
      hydrationGoalMl: 2500,
      limitations: "Dor leve no joelho direito",
      prepStartDate: today(),
    });
    // Lembretes ajustados à rotina: alongar 1 h e revisar hábitos 2h30 antes de dormir.
    expect(p.notificationPrefs).toMatchObject({ stretchTime: "22:00", habitsTime: "20:30" });

    const habitRows = await db.select().from(habits).where(eq(habits.userId, user.id));
    expect(habitRows.map((h) => h.name).sort()).toEqual(starterHabits(p.goals).map((h) => h.name).sort());

    const set = templateSetFor("academia", "intermediario");
    const expected = assignWeekdays(set, [1, 3, 5]);
    const plans = await plansOf(user.id);
    expect(plans.map((x) => x.name)).toEqual(expected.map((e) => TEMPLATE_BY_KEY.get(e.key)!.name));
    expect(plans.map((x) => x.weekdays)).toEqual(expected.map((e) => e.weekdays));
    const items = await db.select().from(workoutPlanExercises).where(inArray(workoutPlanExercises.planId, plans.map((x) => x.id)));
    expect(items.length).toBeGreaterThan(plans.length);
  });

  it("menor de idade: objetivos de perda de peso são descartados, mesmo enviados à força", async () => {
    const teen = await register({ birthDate: birthDateForAge(15), guardianConsent: "on" });
    actAs(teen);
    expect(await completeOnboarding(onboardingForm({ goals: ["perder_peso"] }))).toEqual({ ok: false, error: "Escolha pelo menos um objetivo." });
    await expectRedirect(completeOnboarding(onboardingForm({ goals: ["perder_peso", "energia", "sono"] })), "/hoje");
    expect((await profileOf(teen.id)).goals).toEqual(["energia", "sono"]);
  });

  it("treino em casa: planos sem máquinas de academia", async () => {
    const user = await createUser({ onboarding: { trainingPlace: "casa", experienceLevel: "iniciante", gymDays: ["2", "4"] } });
    const plans = await plansOf(user.id);
    const set = templateSetFor("casa", "iniciante");
    expect(plans).toHaveLength(set.rotation.length + set.extras.length);
    const used = await db
      .select({ equipment: exercises.equipment, name: exercises.name })
      .from(workoutPlanExercises)
      .innerJoin(exercises, eq(exercises.id, workoutPlanExercises.exerciseId))
      .where(inArray(workoutPlanExercises.planId, plans.map((x) => x.id)));
    expect(used.length).toBeGreaterThan(0);
    for (const e of used) expect(e.equipment).not.toMatch(/máquina|polia|leg press|peck deck|rack|banco de supino/i);
  });

  it("refazer a configuração não duplica hábitos nem planos", async () => {
    const user = await createUser();
    const before = { habits: (await db.select().from(habits).where(eq(habits.userId, user.id))).length, plans: (await plansOf(user.id)).length };
    actAs(user);
    await expectRedirect(completeOnboarding(onboardingForm({ goals: ["energia"], gymTime: "07:00" })), "/hoje");
    expect((await db.select().from(habits).where(eq(habits.userId, user.id))).length).toBe(before.habits);
    expect((await plansOf(user.id)).length).toBe(before.plans);
    expect((await profileOf(user.id)).gymTime).toBe("07:00");
  });

  it("valida a rotina (pelo menos um dia de treino, horários válidos) e exige login", async () => {
    const user = await register();
    actAs(user);
    expect(await completeOnboarding(onboardingForm({ gymDays: [] }))).toEqual({ ok: false, error: "Escolha pelo menos um dia de treino." });
    expect(await completeOnboarding(onboardingForm({ wakeTime: "25:00" }))).toMatchObject({ ok: false });
    expect((await db.select().from(profiles).where(eq(profiles.userId, user.id))).length).toBe(0);
    signOut();
    await expectRedirect(completeOnboarding(onboardingForm()), "/entrar");
  });

  it("contas antigas sem data de nascimento informam a data e os aceites na configuração", async () => {
    const user = await register();
    await db.update(users).set({ birthDate: null, termsAcceptedAt: null, healthConsentAt: null }).where(eq(users.id, user.id));
    actAs(user);
    expect(await completeOnboarding(onboardingForm())).toMatchObject({ ok: false });
    await expectRedirect(
      completeOnboarding(onboardingForm({ birthDate: birthDateForAge(40), acceptTerms: "on", healthConsent: "on" })),
      "/hoje",
    );
    const [row] = await db.select().from(users).where(eq(users.id, user.id));
    expect(row?.birthDate).toBe(birthDateForAge(40));
    expect(row?.termsAcceptedAt).toBeInstanceOf(Date);
  });
});
