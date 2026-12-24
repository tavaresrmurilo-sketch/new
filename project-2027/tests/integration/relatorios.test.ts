import { and, eq, isNull } from "drizzle-orm";
import { NextRequest } from "next/server";
import { extractText, getDocumentProxy } from "unpdf";
import { beforeAll, describe, expect, it } from "vitest";
import { GET as reportPdf } from "@/app/api/relatorios/pdf/route";
import { addDays, startOfWeek, zonedNow } from "@/lib/dates";
import { getPeriodReport } from "@/lib/data/reports";
import { db } from "@/lib/db";
import { exercises, habitLogs, habits, hydrationLogs, profiles, sleepLogs, workoutSessions, workoutSets } from "@/lib/db/schema";
import { monthPeriod, weekPeriod, yearPeriod } from "@/lib/reports";
import { actAs, createUser, signOut, TZ, type TestUser } from "./helpers";

let ana: TestUser;
let bia: TestUser;
const today = () => zonedNow(TZ).date;

async function profileOf(user: TestUser) {
  const [p] = await db.select().from(profiles).where(eq(profiles.userId, user.id));
  return p!;
}

/** Treino concluído com séries de carga (e um recorde guardado), numa data. */
async function trainedOn(user: TestUser, date: string, exerciseId: string, name: string, loads: number[], record?: { value: number; previous: number }) {
  const startedAt = new Date(`${date}T10:00:00-03:00`);
  const [s] = await db
    .insert(workoutSessions)
    .values({
      userId: user.id,
      date,
      status: "concluida",
      planName: "Treino A",
      startedAt,
      finishedAt: new Date(startedAt.getTime() + 50 * 60_000),
      perceivedEffort: 7,
      records: record ? [{ exerciseId, name, kind: "carga", value: record.value, previous: record.previous }] : [],
    })
    .returning({ id: workoutSessions.id });
  await db.insert(workoutSets).values(loads.map((loadKg, i) => ({ sessionId: s!.id, exerciseId, setNumber: i + 1, reps: 10, loadKg, completed: true, completedAt: startedAt })));
}

beforeAll(async () => {
  ana = await createUser();
  bia = await createUser();
});

describe("relatórios semanais e mensais", () => {
  it("um hábito só é cobrado do dia em que foi criado em diante", async () => {
    const user = await createUser();
    await db.delete(habits).where(eq(habits.userId, user.id));
    const [h] = await db
      .insert(habits)
      .values({ userId: user.id, name: "Ler dez minutos", createdAt: new Date(`${addDays(today(), -9)}T21:30:00-03:00`) })
      .returning({ id: habits.id });
    await db.insert(habitLogs).values([0, 2, 5].map((n) => ({ userId: user.id, habitId: h!.id, date: addDays(today(), -n) })));
    const year = await getPeriodReport(user.id, await profileOf(user), yearPeriod(null, today()), { min: 7, max: 9 });
    expect(year.current).toMatchObject({ habitsDone: 3, habitsTarget: 10 });
  });

  it("semana: treinos, evolução por exercício, recordes, dias ativos, sono e sugestões, só com os dados da própria pessoa", async () => {
    const [bench] = await db.select({ id: exercises.id, name: exercises.name }).from(exercises).where(and(isNull(exercises.userId), eq(exercises.slug, "supino-reto-barra")));
    const weekStart = startOfWeek(today());
    const lastWeek = addDays(weekStart, -7);
    await trainedOn(ana, lastWeek, bench!.id, bench!.name, [40, 40, 42.5]);
    await trainedOn(ana, weekStart, bench!.id, bench!.name, [45, 45, 47.5], { value: 47.5, previous: 42.5 });
    await db.insert(sleepLogs).values({ userId: ana.id, date: weekStart, bedtime: "23:00", wakeTime: "06:30", durationMin: 450, quality: 4 });
    await db.insert(hydrationLogs).values({ userId: ana.id, date: weekStart, amountMl: 1000 });
    // Bia também treina, mas nada dela aparece no relatório de Ana.
    await trainedOn(bia, weekStart, bench!.id, bench!.name, [100]);

    const profile = await profileOf(ana);
    const r = await getPeriodReport(ana.id, profile, weekPeriod(today(), today()), { min: 7, max: 9 });
    expect(r.current.sessionsDone).toBe(1);
    expect(r.exercises).toEqual([expect.objectContaining({ name: bench!.name, sets: 3, bestLoad: 47.5, prevBestLoad: 42.5 })]);
    expect(r.records).toEqual([expect.objectContaining({ name: bench!.name, value: 47.5, previous: 42.5, date: weekStart })]);
    expect(r.activeDays).toBeGreaterThanOrEqual(1);
    expect(r.sleepByDay.find((d) => d.date === weekStart)?.hours).toBe(7.5);
    expect(r.suggestions.length).toBeGreaterThan(0);
    expect(r.shareText).toMatch(/1 treino concluído, 1 recorde pessoal/);
    expect(r.shareText).not.toMatch(/sono|água|dor/i);

    // Mês: a semana passada conta como período anterior só se cair no mês anterior; a evolução usa o melhor do mês.
    const month = await getPeriodReport(ana.id, profile, monthPeriod(null, today()), { min: 7, max: 9 });
    expect(month.period.kind).toBe("mes");
    expect(month.training.length).toBeGreaterThanOrEqual(4);
    expect(month.training.reduce((a, w) => a + (w.sessions ?? 0), 0)).toBe(month.current.sessionsDone);
  });

  it("PDF: só com sessão, arquivo de verdade com o relatório da própria pessoa", async () => {
    signOut();
    expect((await reportPdf(new NextRequest("https://app.test/api/relatorios/pdf"))).status).toBe(401);

    actAs(ana);
    const res = await reportPdf(new NextRequest("https://app.test/api/relatorios/pdf?periodo=semana"));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/pdf");
    expect(res.headers.get("content-disposition")).toMatch(/attachment; filename="project-2027-relatorio-\d{4}-\d{2}-\d{2}\.pdf"/);
    expect(res.headers.get("cache-control")).toContain("no-store");
    const bytes = new Uint8Array(await res.arrayBuffer());
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe("%PDF-");
    const { text } = await extractText(await getDocumentProxy(bytes), { mergePages: true });
    expect(text).toContain("Relatório semanal");
    expect(text).toContain("Supino");
    expect(text).toContain("47,5 kg");
    expect(text).toContain("Não é um documento médico");
    expect(text).not.toContain("100 kg"); // a carga de Bia não aparece

    const monthly = await reportPdf(new NextRequest("https://app.test/api/relatorios/pdf?periodo=mes&mes=2099-01"));
    expect(monthly.status).toBe(200);
    expect(monthly.headers.get("content-disposition")).toMatch(new RegExp(`relatorio-${today().slice(0, 7)}\\.pdf`));
    const monthText = (await extractText(await getDocumentProxy(new Uint8Array(await monthly.arrayBuffer())), { mergePages: true })).text;
    expect(monthText).toContain("Relatório mensal");
    expect(monthText).toContain("Treinos por semana");
  });
});
