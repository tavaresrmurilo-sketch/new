import { Pool } from "pg";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { retryConnections } from "@/lib/db/retry";
import { checkBeforeReuse } from "@/lib/db/reuse";
import { currentRequest } from "@/lib/host";
import { FakeDatabase, type Mode } from "./fake-database";

const HOST = Symbol.for("@vercel/request-context");

describe("conexões que atravessam a pausa do servidor", () => {
  const open: Array<{ database: FakeDatabase; pool: Pool }> = [];
  let request: unknown;
  async function start(plan: Mode[] = []) {
    const database = new FakeDatabase(plan);
    const pool = new Pool({ connectionString: await database.listen(), max: 5, idleTimeoutMillis: 0, connectionTimeoutMillis: 2_000 });
    retryConnections(checkBeforeReuse(pool, () => request));
    pool.on("error", () => undefined);
    open.push({ database, pool });
    return { database, pool };
  }
  beforeEach(() => {
    request = 1;
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
  });
  afterEach(async () => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    for (const { database, pool } of open.splice(0)) {
      void pool.end();
      await database.close();
    }
  });

  it("no mesmo pedido, a conexão é usada direto", async () => {
    const { database, pool } = await start();
    for (const text of ["a", "b", "c"]) await pool.query(text);
    expect(database).toMatchObject({ connections: 1, queries: ["a", "b", "c"] });
  });

  it("em outro pedido, a mesma conexão é conferida uma vez antes do primeiro uso", async () => {
    const { database, pool } = await start();
    await pool.query("a");
    request = 2;
    await pool.query("b");
    await pool.query("c");
    expect(database).toMatchObject({ connections: 1, queries: ["a", "select 1", "b", "c"] });
  });

  it("caiu durante a pausa: é trocada antes de a gravação sair, e ela sai uma vez só", async () => {
    const { database, pool } = await start();
    await pool.query("a");
    database.dropAll();
    request = 2;
    await pool.query("insert");
    expect(database.connections).toBe(2);
    expect(database.queries.filter((q) => q === "insert")).toHaveLength(1);
  });

  it("ficou muda durante a pausa: as cinco são trocadas com uma espera só", async () => {
    const { database, pool } = await start();
    const screen = Array.from({ length: 12 }, (_, i) => `tela ${i}`);
    await Promise.all(screen.map((text) => pool.query(text)));
    expect(database.connections).toBe(5);
    database.muteAll();
    database.queries.length = 0;
    request = 2;
    const started = Date.now();
    await pool.query("insert");
    await Promise.all(screen.map((text) => pool.query(text)));
    expect(Date.now() - started).toBeLessThan(1_600);
    expect(database.queries.filter((q) => q !== "select 1").sort()).toEqual(["insert", ...screen].sort());
    expect(database.connections).toBeLessThanOrEqual(10);
  });

  it("numa transação, a conferência vem antes do começo e a conexão é a mesma até o fim", async () => {
    const { database, pool } = await start();
    await pool.query("a");
    request = 2;
    const client = await pool.connect();
    for (const step of ["begin", "insert", "commit"]) await client.query(step);
    client.release();
    expect(database).toMatchObject({ connections: 1, queries: ["a", "select 1", "begin", "insert", "commit"] });
  });

  it("dois pedidos ao mesmo tempo não derrubam a conexão um do outro", async () => {
    const { database, pool } = await start();
    const first = await pool.connect();
    await first.query("a");
    request = 2;
    await pool.query("b");
    await first.query("c");
    first.release();
    request = 3;
    await Promise.all([pool.query("d"), pool.query("e")]);
    expect(database.connections).toBe(2);
    expect(database.queries.filter((q) => q !== "select 1").sort()).toEqual(["a", "b", "c", "d", "e"]);
  });

  it("sem saber qual é o pedido, confere a conexão parada há mais de um segundo", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    request = null;
    const { database, pool } = await start();
    await pool.query("a");
    vi.setSystemTime(Date.now() + 500);
    await pool.query("b");
    vi.setSystemTime(Date.now() + 1_500);
    await pool.query("c");
    expect(database.queries).toEqual(["a", "b", "select 1", "c"]);
  });
});

describe("qual é o pedido em andamento", () => {
  const host = globalThis as { [key: symbol]: unknown };
  afterEach(() => void delete host[HOST]);

  it("fora da hospedagem ou de um pedido, não há", () => {
    expect(currentRequest()).toBeNull();
    host[HOST] = { get: () => undefined };
    expect(currentRequest()).toBeNull();
  });

  it("é o registro dele: dois pedidos no mesmo instante são dois", () => {
    const [first, second] = [{ deadline: 1_800_000_000_123 }, { deadline: 1_800_000_000_123 }];
    host[HOST] = { get: () => first };
    expect(currentRequest()).toBe(first);
    expect(currentRequest()).toBe(first);
    host[HOST] = { get: () => second };
    expect(currentRequest()).toBe(second);
  });

  it("se a hospedagem montar um registro a cada consulta, é o prazo", () => {
    host[HOST] = { get: () => ({ deadline: 1_800_000_000_123 }) };
    expect(currentRequest()).toBe(1_800_000_000_123);
    host[HOST] = { get: () => ({ deadline: new Date(1_800_000_000_123).toISOString() }) };
    expect(currentRequest()).toBe(1_800_000_000_123);
  });

  it("se ela usar o mesmo registro para todos os pedidos, também", () => {
    const shared = { deadline: 1_800_000_000_123 };
    host[HOST] = { get: () => shared };
    const first = currentRequest();
    shared.deadline += 5_000;
    expect(currentRequest()).not.toBe(first);
    expect(currentRequest()).toBe(1_800_000_005_123);
  });

  it("sem prazo, é o registro; se ele muda a cada consulta, não há como saber", () => {
    const context = {};
    host[HOST] = { get: () => context };
    expect(currentRequest()).toBe(context);
    host[HOST] = { get: () => ({ deadline: "inválido" }) };
    expect(currentRequest()).toBeNull();
  });
});
