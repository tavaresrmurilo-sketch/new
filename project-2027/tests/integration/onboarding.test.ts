import { asc, eq, inArray } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { planWeek } from "@/app/(app)/nutricao/actions";
import { hideFirstSteps } from "@/app/(app)/hoje/actions";
import { completeOnboarding, saveOnboardingProgress } from "@/app/onboarding/actions";
import { createStarterProfile } from "@/lib/auth/signup";
import { db } from "@/lib/db";
import { exercises, habits, profiles, users, workoutPlanExercises, workoutPlans, workoutSessions } from "@/lib/db/schema";
import { assignWeekdays, templateSetFor, TEMPLATE_BY_KEY } from "@/lib/training/templates";
import { minutesToTime } from "@/lib/dates";
import { wantsFirstSteps } from "@/lib/first-steps";
import { DEFAULT_MEAL_TIMES } from "@/lib/nutrition/slots";
import { starterHabits } from "@/lib/profile-options";
import { firstSteps } from "@/lib/support";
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
      prepStartDate: today(),
    });
    expect(p.limitations?.open(user.id)).toBe("Dor leve no joelho direito");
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
    // Objetivos são opcionais: o de perda de peso é descartado e a conta segue sem objetivo.
    await expectRedirect(completeOnboarding(onboardingForm({ goals: ["perder_peso"] })), "/hoje?personalizado=1");
    expect((await profileOf(teen.id)).goals).toEqual([]);
    await expectRedirect(completeOnboarding(onboardingForm({ goals: ["perder_peso", "energia", "sono"] })), "/hoje?personalizado=1");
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
    await expectRedirect(completeOnboarding(onboardingForm({ goals: ["energia"], gymTime: "07:00" })), "/hoje?personalizado=1");
    expect((await db.select().from(habits).where(eq(habits.userId, user.id))).length).toBe(before.habits);
    expect((await plansOf(user.id)).length).toBe(before.plans);
    const { gymTime, gymDurationMin, mealTimes } = await profileOf(user.id);
    expect(gymTime).toBe("07:00");
    // O pré e o pós-treino vão com o treino; as outras refeições ficam.
    expect([mealTimes.pre_treino.time, mealTimes.pos_treino.time]).toEqual(["06:00", minutesToTime(7 * 60 + gymDurationMin + 30)]);
    expect(mealTimes.jantar).toEqual(DEFAULT_MEAL_TIMES.jantar);
    // Um horário escolhido pela pessoa não muda ao refazer a configuração.
    await db.update(profiles).set({ mealTimes: { ...mealTimes, pre_treino: { time: "06:40", enabled: true } } }).where(eq(profiles.userId, user.id));
    await expectRedirect(completeOnboarding(onboardingForm({ goals: ["energia"], gymTime: "20:00" })), "/hoje?personalizado=1");
    expect((await profileOf(user.id)).mealTimes.pre_treino.time).toBe("06:40");
  });

  it("valida a rotina (horários válidos; dias de treino opcionais) e exige login", async () => {
    const user = await register();
    actAs(user);
    expect(await completeOnboarding(onboardingForm({ wakeTime: "25:00" }))).toMatchObject({ ok: false });
    expect((await db.select().from(profiles).where(eq(profiles.userId, user.id))).length).toBe(0);
    await expectRedirect(completeOnboarding(onboardingForm({ gymDays: [] })), "/hoje?personalizado=1");
    expect((await profileOf(user.id)).gymDays).toEqual([]);
    signOut();
    await expectRedirect(completeOnboarding(onboardingForm()), "/entrar");
  });

  it("conta anterior ao cadastro público é levada a completar o perfil, sem perder rotina nem histórico", async () => {
    const user = await createUser({ onboarding: { gymTime: "06:00", gymDays: ["2", "4", "6"] } });
    // Como as contas criadas antes desta versão: sem data de nascimento, sem aceites e sem objetivos.
    await db.update(users).set({ birthDate: null, termsAcceptedAt: null, healthConsentAt: null }).where(eq(users.id, user.id));
    await db.update(profiles).set({ prepStartDate: "2026-12-05", goals: [] }).where(eq(profiles.userId, user.id));
    await db.insert(workoutSessions).values({ userId: user.id, planName: "Treino antigo", date: "2026-12-06", status: "concluida" });
    const plansBefore = (await plansOf(user.id)).length;

    actAs(user);
    await expectRedirect(planWeek(false), "/onboarding");
    expect(await completeOnboarding(onboardingForm({ birthDate: birthDateForAge(15), goals: ["desempenho"] }))).toMatchObject({ ok: false });
    await expectRedirect(
      completeOnboarding(
        onboardingForm({
          birthDate: birthDateForAge(15),
          guardianConsent: "on",
          acceptTerms: "on",
          healthConsent: "on",
          goals: ["desempenho", "energia", "perder_peso"],
          gymTime: "06:00",
          gymDays: ["2", "4", "6"],
        }),
      ),
      "/hoje?personalizado=1",
    );
    const p = await profileOf(user.id);
    expect(p.prepStartDate).toBe("2026-12-05");
    expect(p.goals).toEqual(["desempenho", "energia"]); // menor de idade: sem meta de perda de peso
    expect(p).toMatchObject({ gymTime: "06:00", gymDays: [2, 4, 6] });
    const [row] = await db.select().from(users).where(eq(users.id, user.id));
    expect(row).toMatchObject({ birthDate: birthDateForAge(15) });
    expect(row?.termsAcceptedAt).toBeInstanceOf(Date);
    expect(row?.guardianConsentAt).toBeInstanceOf(Date);
    expect((await plansOf(user.id)).length).toBe(plansBefore);
    expect(await db.select().from(workoutSessions).where(eq(workoutSessions.userId, user.id))).toHaveLength(1);
    expect(await planWeek(false)).toMatchObject({ ok: true });
  });

  it("guarda cada etapa sem terminar: nada de ficha ou hábito criado, e “Salvar e sair” volta para Hoje", async () => {
    const user = await register();
    actAs(user);
    // Antes de a conta estar pronta (sem perfil), não há o que guardar pela metade.
    expect(await saveOnboardingProgress(onboardingForm())).toMatchObject({ ok: false });
    expect(await db.select().from(profiles).where(eq(profiles.userId, user.id))).toHaveLength(0);

    await expectRedirect(completeOnboarding(onboardingForm({ goals: [], gymDays: [], createHabits: "", importTemplates: "" })), "/hoje?personalizado=1");
    const start = await profileOf(user.id);
    expect(await saveOnboardingProgress(onboardingForm({ name: "Nome Novo", goals: ["energia"], gymDays: ["2"], limitations: "Dor no ombro", createHabits: "on", importTemplates: "on" }))).toMatchObject({ ok: true });
    const half = await profileOf(user.id);
    expect(half).toMatchObject({ goals: ["energia"], gymDays: [2] });
    expect(half.limitations?.open(user.id)).toBe("Dor no ombro");
    expect(half.onboardedAt).toEqual(start.onboardedAt);
    expect((await db.select().from(users).where(eq(users.id, user.id)))[0]?.name).toBe("Nome Novo");
    expect(await plansOf(user.id)).toHaveLength(0);
    expect(await db.select().from(habits).where(eq(habits.userId, user.id))).toHaveLength(0);

    await expectRedirect(saveOnboardingProgress(onboardingForm({ goals: ["energia", "sono"], sair: "1" })), "/hoje?personalizado=parte");
    expect((await profileOf(user.id)).goals).toEqual(["energia", "sono"]);
    // O que não passa na conferência final também não passa aqui.
    expect(await saveOnboardingProgress(onboardingForm({ wakeTime: "25:00" }))).toMatchObject({ ok: false });
    expect(await saveOnboardingProgress(onboardingForm({ hydrationGoalMl: "9000" }))).toMatchObject({ ok: false });
    signOut();
    await expectRedirect(saveOnboardingProgress(onboardingForm()), "/entrar");
  });

  it("guardar por etapa não afrouxa nada para menores: metas de peso caem e sem a ciência do responsável nada é salvo", async () => {
    const teen = await register({ birthDate: birthDateForAge(15), guardianConsent: "on" });
    actAs(teen);
    await expectRedirect(completeOnboarding(onboardingForm({ goals: ["energia"] })), "/hoje?personalizado=1");
    expect(await saveOnboardingProgress(onboardingForm({ goals: ["perder_peso", "sono"] }))).toMatchObject({ ok: true });
    expect((await profileOf(teen.id)).goals).toEqual(["sono"]);
    expect(await saveOnboardingProgress(onboardingForm({ hydrationGoalMl: "4500" }))).toMatchObject({ ok: false });

    await db.update(users).set({ guardianConsentAt: null }).where(eq(users.id, teen.id));
    // Nem marcando a caixa: a ciência só é registrada no cadastro ou no fim do passo a passo.
    expect(await saveOnboardingProgress(onboardingForm({ goals: ["energia"], guardianConsent: "on" }))).toMatchObject({ ok: false });
    expect((await profileOf(teen.id)).goals).toEqual(["sono"]);
    expect((await db.select().from(users).where(eq(users.id, teen.id)))[0]?.guardianConsentAt).toBeNull();
  });

  it("primeiros passos: começam pela personalização, somem ao ocultar e continuam em Ajuda", async () => {
    const user = await register();
    actAs(user);
    await createStarterProfile(user.id, { birthDate: birthDateForAge(30), timezone: "America/Sao_Paulo", body: { weightKg: null, heightCm: null } });
    const steps = await firstSteps(user.id);
    expect(steps[0]).toMatchObject({ key: "personalizar", done: false, href: "/personalizar" });
    expect(steps.every((s) => !s.done)).toBe(true);
    expect(wantsFirstSteps(await profileOf(user.id), Date.now())).toBe(true);

    await expectRedirect(completeOnboarding(onboardingForm({ goals: [], importTemplates: "on" })), "/hoje?personalizado=1");
    const after = Object.fromEntries((await firstSteps(user.id)).map((s) => [s.key, s.done]));
    // Terminou o passo a passo (mesmo sem escolher objetivo) e ganhou as fichas prontas.
    expect(after).toMatchObject({ personalizar: true, ficha: true, agua: false, treino: false });

    expect(await hideFirstSteps()).toMatchObject({ ok: true });
    const hidden = await profileOf(user.id);
    expect(wantsFirstSteps(hidden, Date.now())).toBe(false);
    expect(hidden.uiPrefs.personalizedAt).toBeTruthy(); // ocultar não apaga as outras preferências
    expect(await firstSteps(user.id)).toHaveLength(steps.length);
  });

  it("contas antigas sem data de nascimento informam a data e os aceites na configuração", async () => {
    const user = await register();
    await db.update(users).set({ birthDate: null, termsAcceptedAt: null, healthConsentAt: null }).where(eq(users.id, user.id));
    actAs(user);
    expect(await completeOnboarding(onboardingForm())).toMatchObject({ ok: false });
    await expectRedirect(
      completeOnboarding(onboardingForm({ birthDate: birthDateForAge(40), acceptTerms: "on", healthConsent: "on" })),
      "/hoje?personalizado=1",
    );
    const [row] = await db.select().from(users).where(eq(users.id, user.id));
    expect(row?.birthDate).toBe(birthDateForAge(40));
    expect(row?.termsAcceptedAt).toBeInstanceOf(Date);
  });
});
