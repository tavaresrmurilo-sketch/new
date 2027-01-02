import { and, eq, inArray, sql } from "drizzle-orm";
import { Pool } from "pg";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { quotas } from "@/lib/admin/consumption";
import { utcDay } from "@/lib/activity";
import { db } from "@/lib/db";
import { apiUsage, cronLocks } from "@/lib/db/schema";
import { noteDocument } from "@/lib/meter";

/** O banco e a hospedagem têm cotas por mês: o app mede quanto gasta e não gasta com visitas anônimas. */

// O que fica para depois da resposta só roda quando ela sai, como no servidor de verdade (ver `serve`).
const later = vi.hoisted(() => [] as Array<() => unknown>);
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: (task: () => unknown) => void later.push(task) }));

const HOST = Symbol.for("@vercel/request-context");
type Meter = { pool: Pool; lastSave: number; lastQuery: number; calls: number };
const host = globalThis as unknown as { [HOST]?: { get: () => unknown }; __p27meter?: Meter };
const meter = host.__p27meter!;
const AWAKE = 320;

const measured = async () => {
  const rows = await db.select().from(apiUsage).where(and(inArray(apiUsage.service, ["vercel", "banco"]), eq(apiUsage.date, utcDay())));
  return Object.fromEntries(rows.map((r) => [`${r.service}/${r.metric}`, r.value]));
};
/** O banco "acordado até" daqui a tantos segundos (negativo: dormiu há esse tempo). */
const awakeFor = (seconds: number) => db.insert(cronLocks).values({ job: "banco", lockedUntil: new Date(Date.now() + seconds * 1000) }).onConflictDoUpdate({ target: cronLocks.job, set: { lockedUntil: sql`excluded.locked_until` } });
/** Atende um pedido, como a hospedagem entrega, e espera o que vem depois da resposta. */
const serve = async (work: () => Promise<unknown>) => {
  host[HOST] = { get: () => context };
  const context = { deadline: Date.now() + 60_000 + Math.random() };
  process.env.VERCEL = "1";
  try {
    await work();
  } finally {
    delete host[HOST];
    delete process.env.VERCEL;
  }
  await Promise.all(later.splice(0).map((task) => task()));
};
const query = () => db.execute(sql`select 1`);

describe("medidor de consumo", () => {
  beforeEach(async () => {
    await db.delete(apiUsage).where(inArray(apiUsage.service, ["vercel", "banco"]));
    await db.delete(cronLocks).where(eq(cronLocks.job, "banco"));
    meter.calls = 0;
    meter.lastSave = 0;
  });
  afterEach(() => vi.restoreAllMocks());

  it("um pedido conta uma vez, tenha quantas consultas tiver; um documento conta também a porta de entrada", async () => {
    await serve(async () => {
      await Promise.all([query(), query()]);
      await query();
    });
    expect(await measured()).toMatchObject({ "vercel/chamadas": 1, "banco/segundos_ativos": AWAKE, "vercel/cpu_ms": expect.any(Number), "banco/bytes": expect.any(Number) });
    meter.lastSave = 0;
    await serve(async () => {
      noteDocument();
      await query();
    });
    expect((await measured())["vercel/chamadas"]).toBe(3);
  });

  it("soma no máximo a cada 5 segundos, e o que ficou para trás vai na soma seguinte", async () => {
    for (let i = 0; i < 4; i++) await serve(query);
    expect((await measured())["vercel/chamadas"]).toBe(1);
    meter.lastSave = Date.now() - 6_000;
    await serve(query);
    expect((await measured())["vercel/chamadas"]).toBe(5);
  });

  it("visita que não usa o banco não o acorda: fica para quando ele já estiver em uso", async () => {
    await serve(query);
    meter.lastSave = meter.lastQuery = Date.now() - 60_000;
    await serve(async () => noteDocument());
    expect((await measured())["vercel/chamadas"]).toBe(1);
    expect(meter.calls).toBe(2);
    await serve(query);
    expect((await measured())["vercel/chamadas"]).toBe(4);
  });

  it("horas do banco: conta só o que cada uso acrescenta ao tempo acordado", async () => {
    const add = async (seconds: number) => {
      await awakeFor(seconds);
      const before = (await measured())["banco/segundos_ativos"] ?? 0;
      meter.lastSave = 0;
      await serve(query);
      return (await measured())["banco/segundos_ativos"]! - before;
    };
    // Já tinha dormido: os 5 minutos inteiros, mais o que ele leva para dormir.
    expect(await add(-3_600)).toBe(AWAKE);
    // Usado há 20 segundos: só os 20 que o novo uso acrescenta.
    expect(Math.abs((await add(AWAKE - 20)) - 20)).toBeLessThanOrEqual(1);
    expect((await quotas()).find((q) => q.key === "banco_horas")!.used).toBeCloseTo((((await measured())["banco/segundos_ativos"]! / 3600) * 0.25), 5);
  });

  it("vários servidores ao mesmo tempo não contam as mesmas horas duas vezes", async () => {
    await awakeFor(-60);
    const pools = Array.from({ length: 6 }, () => new Pool({ connectionString: process.env.DATABASE_URL, max: 1 }));
    const servers = [];
    for (const pool of pools) {
      vi.resetModules();
      host.__p27meter = undefined;
      const own = await import("@/lib/meter");
      own.watchDatabase(pool);
      servers.push(own);
    }
    host.__p27meter = meter;
    await Promise.all(servers.map((server) => serve(async () => server.noteQuery())));
    await Promise.all(pools.map((pool) => pool.end()));
    const total = await measured();
    expect(total["vercel/chamadas"]).toBe(6);
    expect(total["banco/segundos_ativos"]).toBeGreaterThanOrEqual(AWAKE);
    expect(total["banco/segundos_ativos"]).toBeLessThanOrEqual(AWAKE + 2);
  });

  it("se a soma falhar, nada se perde: vai tudo na próxima", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const pool = meter.pool;
    const send = pool.query.bind(pool) as (...args: unknown[]) => unknown;
    const spy = vi.spyOn(pool, "query").mockImplementation(((...args: unknown[]) => (String(args[0]).includes("insert into api_usage") ? Promise.reject(new Error("banco fora do ar")) : send(...args))) as never);
    await serve(query);
    spy.mockRestore();
    expect(warn).toHaveBeenCalledWith("[medidor]", "banco fora do ar");
    expect(await measured()).toEqual({});
    meter.lastSave = 0;
    await serve(query);
    expect((await measured())["vercel/chamadas"]).toBe(2);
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
