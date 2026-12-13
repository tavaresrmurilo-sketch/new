import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { applyLegacyUpdates, keepLegacyContent } from "@/app/(app)/_legacy/actions";
import { getProfile } from "@/lib/auth/session";
import { getLegacyItems } from "@/lib/data/legacy";
import { db } from "@/lib/db";
import * as t from "@/lib/db/schema";
import { actAs, createUser, today, type TestUser } from "./helpers";

let old: TestUser;
let other: TestUser;
let habitId: string;

/** Conta criada na versão pessoal: hábito, foco de ficha e marco antigos, com histórico. */
async function seedLegacy(user: TestUser) {
  const [habit] = await db.insert(t.habits).values({ userId: user.id, name: "Visualização dos saltos", icon: "brain", color: "cyan" }).returning({ id: t.habits.id });
  await db.insert(t.habitLogs).values({ userId: user.id, habitId: habit!.id, date: today() });
  await db.insert(t.workoutPlans).values({ userId: user.id, name: "Ficha A — Potência de pernas e core", focus: "Impulsão, aterrissagem e posição corporal" });
  await db.update(t.profiles).set({ returnLabel: "Retorno aos treinos na piscina" }).where(eq(t.profiles.userId, user.id));
  return habit!.id;
}

beforeAll(async () => {
  old = await createUser();
  other = await createUser();
  habitId = await seedLegacy(old);
  await seedLegacy(other);
});

describe("conteúdos de versões antigas (regressão: 'Visualização dos saltos')", () => {
  it("são encontrados para revisão, sem mudar nada sozinho", async () => {
    const items = await getLegacyItems(old.id, (await getProfile(old.id))!);
    expect(items.map((i) => i.kind).sort()).toEqual(["ficha", "habito", "marco"]);
    expect(items.find((i) => i.kind === "habito")).toMatchObject({ from: "Visualização dos saltos", to: "Respiração e foco (5 min)" });
    const [habit] = await db.select().from(t.habits).where(eq(t.habits.id, habitId));
    expect(habit!.name).toBe("Visualização dos saltos");
  });

  it("'Manter como está' esconde a sugestão e não altera nada", async () => {
    actAs(old);
    expect(await keepLegacyContent()).toMatchObject({ ok: true });
    const profile = (await getProfile(old.id))!;
    expect(profile.uiPrefs.legacyKeptAt).toBeTruthy();
    expect(await getLegacyItems(old.id, profile)).toEqual([]);
    expect((await db.select().from(t.habits).where(eq(t.habits.id, habitId)))[0]!.name).toBe("Visualização dos saltos");
  });

  it("'Trocar' renomeia mantendo o histórico, e só na própria conta", async () => {
    actAs(old);
    expect(await applyLegacyUpdates()).toMatchObject({ ok: true, message: "3 itens atualizados. O histórico foi mantido." });
    const [habit] = await db.select().from(t.habits).where(eq(t.habits.id, habitId));
    expect(habit).toMatchObject({ name: "Respiração e foco (5 min)", icon: "brain" });
    expect(await db.select().from(t.habitLogs).where(eq(t.habitLogs.habitId, habitId))).toHaveLength(1);
    const plans = await db.select().from(t.workoutPlans).where(eq(t.workoutPlans.userId, old.id));
    expect(plans.find((p) => p.name === "Ficha A — Potência de pernas e core")!.focus).toBe("Potência de pernas, equilíbrio e core");
    expect((await getProfile(old.id))!.returnLabel).toBe("Meu marco");
    expect(await getLegacyItems(old.id, (await getProfile(old.id))!, true)).toEqual([]);

    // A outra conta continua com os seus itens (só ela decide).
    expect(await getLegacyItems(other.id, (await getProfile(other.id))!)).toHaveLength(3);
  });
});
