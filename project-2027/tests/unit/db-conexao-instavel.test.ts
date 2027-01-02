import { drizzle } from "drizzle-orm/node-postgres";
import { sql } from "drizzle-orm";
import { Pool } from "pg";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { retryConnections } from "@/lib/db/retry";
import { FakeDatabase, type Mode } from "./fake-database";

describe("abrir a conexão com o banco", () => {
  const open: Array<{ database: FakeDatabase; pool: Pool }> = [];
  async function start(plan: Mode[], { after, timeout = 2_000, retry = true }: { after?: Mode; timeout?: number; retry?: boolean } = {}) {
    const database = new FakeDatabase(plan, after);
    const pool = new Pool({ connectionString: await database.listen(), max: 5, connectionTimeoutMillis: timeout });
    if (retry) retryConnections(pool);
    pool.on("error", () => undefined);
    open.push({ database, pool });
    return { database, pool };
  }
  beforeEach(() => void vi.spyOn(console, "warn").mockImplementation(() => undefined));
  afterEach(async () => {
    vi.restoreAllMocks();
    for (const { database, pool } of open.splice(0)) {
      if (!pool.ending) void pool.end();
      await database.close();
    }
  });

  it("sem a repetição, uma única falha chega a quem está usando o app", async () => {
    const { pool } = await start(["vencida"], { retry: false });
    await expect(pool.query("select 1")).rejects.toThrow("Authentication timed out");
  });

  it.each(["vencida", "cai", "muda"] as const)("a primeira conexão %s: a consulta é respondida, e enviada uma vez só", async (mode) => {
    const { database, pool } = await start([mode], { timeout: 300 });
    await expect(pool.query("select 1")).resolves.toMatchObject({ rows: [] });
    expect(database).toMatchObject({ connections: 2, queries: ["select 1"] });
  });

  it("vale também para transações, que pedem uma conexão só para elas", async () => {
    const { database, pool } = await start(["cai", "vencida"]);
    const client = await pool.connect();
    for (const step of ["begin", "insert", "commit"]) await client.query(step);
    client.release();
    expect(database).toMatchObject({ connections: 3, queries: ["begin", "insert", "commit"] });
  });

  it("o Drizzle continua reconhecendo o conjunto de conexões, mesmo com os nomes encurtados na compilação", async () => {
    const { pool } = await start(["cai"]);
    // Sem reconhecer, ele mandaria o "begin", os comandos e o "commit" por conexões diferentes.
    expect(pool).toBeInstanceOf(Pool);
    expect(Object.getPrototypeOf(pool).constructor).toBe(Pool);
    const checkouts = vi.spyOn(pool, "query");
    await drizzle({ client: pool }).transaction((tx) => tx.execute(sql`insert`));
    expect(checkouts).not.toHaveBeenCalled();
  });

  it("uma tela inteira de consultas ao mesmo tempo: todas respondidas, nenhuma repetida", async () => {
    const { database, pool } = await start(["cai", "vencida", "cai", "vencida", "cai"]);
    const texts = Array.from({ length: 12 }, (_, i) => `select ${i}`);
    await Promise.all(texts.map((text) => pool.query(text)));
    expect([...database.queries].sort()).toEqual([...texts].sort());
  });

  it("banco fora do ar: três tentativas, e o erro de verdade", async () => {
    const { database, pool } = await start([], { after: "vencida" });
    await expect(pool.query("select 1")).rejects.toMatchObject({ code: "08P01", message: "Authentication timed out" });
    expect(database.connections).toBe(3);
  });

  it("banco que não responde: só mais uma tentativa, para a espera não triplicar", async () => {
    const { database, pool } = await start([], { after: "muda", timeout: 300 });
    await expect(pool.query("select 1")).rejects.toThrow(/timeout/i);
    expect(database.connections).toBe(2);
  });

  it("senha errada não se resolve tentando de novo", async () => {
    const { database, pool } = await start([], { after: "senha" });
    await expect(pool.query("select 1")).rejects.toMatchObject({ code: "28P01" });
    expect(database.connections).toBe(1);
  });

  it("consulta já enviada nunca é repetida: ela pode ter sido gravada", async () => {
    const { database, pool } = await start(["cai na consulta"]);
    await expect(pool.query("insert")).rejects.toThrow();
    expect(database).toMatchObject({ connections: 1, queries: ["insert"] });
  });

  it("depois de encerrado, não tenta mais", async () => {
    const { database, pool } = await start([]);
    await pool.end();
    await expect(pool.query("select 1")).rejects.toThrow(/after calling end/);
    expect(database.connections).toBe(0);
  });
});
