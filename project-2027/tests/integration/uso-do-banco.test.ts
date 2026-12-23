import { and, desc, eq, sql } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GET as cronReminders } from "@/app/api/cron/reminders/route";
import { computeUsage, recordComputeTime } from "@/lib/admin/compute";
import { utcDay } from "@/lib/activity";
import { db } from "@/lib/db";
import { apiUsage, cronRuns } from "@/lib/db/schema";

/** O banco tem horas limitadas por mês: o app mede quantas usa e não gasta com visitas anônimas. */

afterEach(() => vi.restoreAllMocks());

const activeToday = async () =>
  (
    await db
      .select({ value: apiUsage.value })
      .from(apiUsage)
      .where(and(eq(apiUsage.service, "banco"), eq(apiUsage.metric, "segundos_ativos"), eq(apiUsage.date, utcDay())))
  )[0]?.value ?? 0;

describe("horas de uso do banco", () => {
  it("cada execução dos lembretes soma o tempo desde a anterior e guarda desde quando o banco está ligado", async () => {
    await db.delete(cronRuns).where(eq(cronRuns.job, "lembretes"));
    await db.delete(apiUsage).where(eq(apiUsage.service, "banco"));
    const run = () => cronReminders(new NextRequest("http://localhost/api/cron/reminders", { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } }));

    expect((await run()).status).toBe(200);
    // Primeira medição: ainda não há com o que comparar.
    expect(await activeToday()).toBe(0);
    const last = async () => (await db.select().from(cronRuns).where(eq(cronRuns.job, "lembretes")).orderBy(desc(cronRuns.startedAt)).limit(1))[0]!;
    const { rows } = await db.execute<{ since: Date }>(sql`select pg_postmaster_start_time() as since`);
    expect(new Date((await last()).details.bancoDesde as string)).toEqual(new Date(rows[0]!.since));

    // Execução anterior há 15 minutos, com o banco ligado desde antes dela.
    await db.update(cronRuns).set({ startedAt: sql`now() - interval '15 minutes'`, details: { bancoDesde: "2020-01-01T00:00:00.000Z" } }).where(eq(cronRuns.job, "lembretes"));
    const since = await recordComputeTime();
    const expected = Math.min(300, Math.max(0, (Date.parse(since) - (Date.now() - 900_000)) / 1000)) + Math.min(900, (Date.now() - Date.parse(since)) / 1000);
    expect(Math.abs((await activeToday()) - expected)).toBeLessThanOrEqual(3);
    expect((await computeUsage()).hours).toBeCloseTo(((await activeToday()) / 3600) * 0.25, 5);
  });
});

describe("situação do servidor", () => {
  it("visitas em massa viram uma única consulta; uma falha é conferida de novo logo depois", async () => {
    const query = vi.fn(() => db.execute(sql`select 1`));
    vi.resetModules();
    vi.doMock("@/lib/db", () => ({ db: { execute: query } }));
    const { GET } = await import("@/app/api/health/route");
    vi.doUnmock("@/lib/db");
    const now = vi.spyOn(Date, "now");
    const start = 1_800_000_000_000;
    now.mockReturnValue(start);
    const answers = await Promise.all(Array.from({ length: 50 }, () => GET()));
    expect(answers.every((r) => r.status === 200 && r.headers.get("cache-control") === "no-store")).toBe(true);
    expect(await answers[0]!.json()).toEqual({ ok: true, database: "ok" });
    now.mockReturnValue(start + 29_000);
    await GET();
    expect(query).toHaveBeenCalledTimes(1);

    query.mockRejectedValueOnce(new Error("fora do ar"));
    now.mockReturnValue(start + 31_000);
    const down = await GET();
    expect(down.status).toBe(503);
    expect(await down.json()).toEqual({ ok: false, database: "indisponível" });
    now.mockReturnValue(start + 34_000);
    expect((await GET()).status).toBe(503);
    now.mockReturnValue(start + 37_000);
    expect((await GET()).status).toBe(200);
    expect(query).toHaveBeenCalledTimes(3);
  });
});
