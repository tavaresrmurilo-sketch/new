import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { utcDay } from "@/lib/activity";
import { quotas } from "@/lib/admin/consumption";
import { checkIncidents } from "@/lib/admin/incidents";
import { addUtcDays } from "@/lib/admin/metrics";
import { db } from "@/lib/db";
import { apiUsage, incidents, notifications } from "@/lib/db/schema";
import { economyLevel, growthBrake, isEnabled } from "@/lib/flags";
import { createUser, makeAdmin, type TestUser } from "./helpers";

/** Do gasto medido ao aviso e às proteções, com o banco de verdade: nada aqui depende de alguém olhar o painel. */

vi.mock("web-push", () => ({ setVapidDetails: () => {}, sendNotification: async () => ({ statusCode: 201 }) }));

const now = new Date("2027-01-20T12:00:00Z");
let admin: TestUser;
let person: TestUser;

const MEASURED = ["vercel", "banco"];
/** O mesmo gasto em cada um dos últimos 30 dias completos. */
const spend = async (service: string, metric: string, perDay: number) => {
  await db.delete(apiUsage).where(inArray(apiUsage.service, MEASURED));
  const today = utcDay(now);
  await db.insert(apiUsage).values(Array.from({ length: 30 }, (_, i) => ({ date: addUtcDays(today, -1 - i), service, metric, value: perDay })));
};
const openOf = async (kind: string) => (await db.select().from(incidents).where(and(eq(incidents.kind, kind), isNull(incidents.resolvedAt))))[0];
const noticesTo = async (who: TestUser) => (await db.select().from(notifications).where(eq(notifications.userId, who.id)).orderBy(desc(notifications.createdAt))).filter((n) => n.dedupeKey?.startsWith("incidente:") && /Hospedagem|Banco perto/.test(n.title));
const state = async () => ({ economy: await economyLevel(), brake: await growthBrake(), signup: await isEnabled("cadastro") });

beforeAll(async () => {
  [admin, person] = [await createUser(), await createUser()];
  await makeAdmin(admin);
  await db.delete(incidents);
});
afterAll(async () => {
  await db.delete(apiUsage).where(inArray(apiUsage.service, MEASURED));
  await checkIncidents(now);
});

describe("cotas dos planos gratuitos", () => {
  it("com folga: nenhum aviso, nenhuma proteção ligada", async () => {
    await spend("vercel", "chamadas", 10_000);
    await checkIncidents(now);
    expect(await openOf("hospedagem")).toBeUndefined();
    expect(await state()).toEqual({ economy: "normal", brake: false, signup: true });
  });

  it("perto do limite: avisa só os administradores, uma vez, e o app passa a poupar", async () => {
    await spend("vercel", "chamadas", 28_500); // 29 dias completos mais hoje, que ainda não gastou nada: 826.500
    await checkIncidents(now);
    expect(await openOf("hospedagem")).toMatchObject({ severity: "aviso", title: "Hospedagem perto do limite de chamadas", detail: expect.stringContaining("826.500 de 1.000.000 nos últimos 30 dias (83%)") });
    await checkIncidents(now);
    expect((await noticesTo(admin)).map((n) => n.title)).toEqual(["Incidente: Hospedagem perto do limite de chamadas"]);
    expect(await noticesTo(person)).toEqual([]);
    expect(await state()).toEqual({ economy: "atencao", brake: false, signup: true });
  });

  it("ficou grave: avisa de novo, uma vez, para o pré-carregamento e pausa contas novas", async () => {
    await spend("vercel", "chamadas", 32_000);
    // Hoje já passou do ritmo: 97% agora, e os próximos dias não cabem.
    await db.insert(apiUsage).values({ date: utcDay(now), service: "vercel", metric: "chamadas", value: 45_000 });
    const before = await openOf("hospedagem");
    await checkIncidents(now);
    await checkIncidents(now);
    expect(await openOf("hospedagem")).toMatchObject({ id: before!.id, severity: "grave", detail: expect.stringContaining("Contas novas estão pausadas") });
    expect((await noticesTo(admin)).map((n) => n.title).sort()).toEqual(["Ficou grave: Hospedagem perto do limite de chamadas", "Incidente: Hospedagem perto do limite de chamadas"]);
    expect(await state()).toEqual({ economy: "economia", brake: true, signup: false });
  });

  it("voltou a sobrar: fecha o aviso e solta tudo sozinho", async () => {
    await spend("vercel", "chamadas", 10_000);
    await checkIncidents(now);
    expect(await openOf("hospedagem")).toBeUndefined();
    expect(await state()).toEqual({ economy: "normal", brake: false, signup: true });
  });

  it("horas do banco: diz em que dia acabam e não mexe no pré-carregamento, que não as gasta", async () => {
    await spend("banco", "segundos_ativos", 20 * 3600); // 20 h por dia acordado = 5 CU-h por dia
    const hours = (await quotas(now)).find((q) => q.key === "banco_horas")!;
    // 19 dias completos de janeiro: 95 de 100. Faltam 5, um dia de uso.
    expect(hours).toMatchObject({ used: 95, share: 0.95 });
    expect(hours.endsAt).toEqual(new Date("2027-01-21T12:00:00Z"));
    await checkIncidents(now);
    expect(await openOf("processamento")).toMatchObject({ severity: "grave", detail: expect.stringMatching(/^95 CU-h de 100 CU-h neste mês \(95%\)\. No ritmo atual, acaba por volta de 21 jan\./) });
    expect(await state()).toEqual({ economy: "normal", brake: true, signup: false });
  });

  it("vira o mês: a cota volta e as proteções soltam", async () => {
    await checkIncidents(new Date("2027-02-09T12:00:00Z"));
    expect(await openOf("processamento")).toBeUndefined();
    expect(await state()).toEqual({ economy: "normal", brake: false, signup: true });
  });
});
