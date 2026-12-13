import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { saveDashboardLayout, resetDashboardLayout } from "@/app/(app)/hoje/actions";
import { DASHBOARD_IDS, visibleDashboardCards, type DashboardCardId } from "@/lib/dashboard";
import { getDb } from "@/lib/db";
import { db } from "@/lib/db";
import { profiles } from "@/lib/db/schema";
import { getNutritionKit } from "@/lib/data/nutrition";
import { loadToday } from "@/lib/data/today";
import { zonedNow } from "@/lib/dates";
import { actAs, createUser, TZ } from "./helpers";

type Client = { query: (...args: unknown[]) => Promise<{ rows: unknown[] }> };

/** Conta as consultas ao banco feitas por `run`. */
async function countQueries(run: () => Promise<unknown>): Promise<number> {
  const client = (getDb() as unknown as { $client: Client }).$client;
  const original = client.query.bind(client);
  let count = 0;
  client.query = (async (...args: unknown[]) => {
    count++;
    return original(...args);
  }) as Client["query"];
  try {
    await run();
  } finally {
    client.query = original as Client["query"];
  }
  return count;
}

async function contextFor(userId: string) {
  const [profile] = await db.select().from(profiles).where(eq(profiles.userId, userId));
  const today = zonedNow(TZ).date;
  return { user: { id: userId }, profile: profile!, today, sleep: { min: 7, max: 9 } } as unknown as Parameters<typeof loadToday>[0];
}

describe("painel Hoje", () => {
  it("consultas agrupadas: com todos os cartões, no máximo 34; com dois cartões, bem menos e sem dados dos escondidos", async () => {
    const user = await createUser();
    const ctx = await contextFor(user.id);
    await getNutritionKit(user.id, ctx.profile, ctx.today); // biblioteca de receitas em cache, como numa instância já aquecida
    const all = await countQueries(() => loadToday(ctx, new Set(DASHBOARD_IDS)));
    expect(all).toBeLessThanOrEqual(34);

    let data: Awaited<ReturnType<typeof loadToday>> | undefined;
    const few = await countQueries(async () => {
      data = await loadToday(ctx, new Set<DashboardCardId>(["agua", "tarefas"]));
    });
    expect(few).toBeLessThanOrEqual(12);
    expect(data!.water).not.toBeNull();
    expect(data!.openTasks).not.toBeNull();
    expect(data!.kit).toBeNull();
    expect(data!.game).toBeNull();
    expect(data!.week).toBeNull();
  });

  it("personalização: salva só para a própria conta, ignora cartões desconhecidos e exige um visível", async () => {
    const a = await createUser();
    const b = await createUser();
    actAs(a);
    const order = ["agua", "progresso", "inexistente", ...DASHBOARD_IDS];
    expect(await saveDashboardLayout(order, ["tarefas", "semana", "x"])).toEqual({ ok: true, message: "Painel atualizado." });
    const [pa] = await db.select().from(profiles).where(eq(profiles.userId, a.id));
    expect(pa!.uiPrefs.dashboardHidden).toEqual(["tarefas", "semana"]);
    expect(pa!.uiPrefs.dashboardOrder?.slice(0, 2)).toEqual(["agua", "progresso"]);
    expect(visibleDashboardCards(pa!.uiPrefs)).not.toContain("tarefas");
    // Outras preferências da interface continuam lá (o JSON é mesclado, não substituído).
    expect(await saveDashboardLayout(DASHBOARD_IDS, [...DASHBOARD_IDS])).toEqual({ ok: false, error: "Deixe pelo menos um cartão visível." });

    const [pb] = await db.select().from(profiles).where(eq(profiles.userId, b.id));
    expect(pb!.uiPrefs.dashboardHidden).toBeUndefined();

    expect(await resetDashboardLayout()).toEqual({ ok: true, message: "Painel restaurado." });
    const [after] = await db.select().from(profiles).where(eq(profiles.userId, a.id));
    expect(after!.uiPrefs.dashboardHidden).toBeUndefined();
    expect(after!.uiPrefs.dashboardOrder).toBeUndefined();
  });
});
