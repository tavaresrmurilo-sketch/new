import "server-only";
import { attachDatabasePool } from "@vercel/functions";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { databaseUrl } from "@/lib/env";
import { safeErrorMessage } from "@/lib/safe-log";
import { poolOptions } from "./pool";
import * as schema from "./schema";

export type Db = NodePgDatabase<typeof schema>;

/**
 * Banco de dados via node-postgres (TCP) — o mesmo driver em produção (Neon), nos testes e no
 * computador. Na Vercel (Fluid compute), `attachDatabasePool` mantém a função ativa só o tempo
 * de fechar as conexões ociosas antes de ela ser suspensa: assim nenhuma conexão "morta" fica
 * no pool e o banco da Neon pode dormir (escala a zero) entre os acessos.
 */
function createDb(): Db {
  const pool = new Pool(poolOptions(databaseUrl()));
  // Conexão ociosa derrubada pelo servidor (ex.: Neon suspenso): o pool descarta o cliente.
  // Sem este ouvinte, o evento "error" derrubaria o processo.
  pool.on("error", (err) => console.error("[db] conexão ociosa encerrada:", safeErrorMessage(err)));
  if (process.env.VERCEL) attachDatabasePool(pool);
  return drizzle({ client: pool, schema });
}

const globalForDb = globalThis as unknown as { __p27db?: Db };

export function getDb(): Db {
  if (!globalForDb.__p27db) globalForDb.__p27db = createDb();
  return globalForDb.__p27db;
}

/** Proxy preguiçoso: a conexão só é criada no primeiro uso (o build não precisa do banco). */
export const db: Db = new Proxy({} as Db, {
  get(_target, prop) {
    const real = getDb();
    const value = Reflect.get(real, prop, real);
    return typeof value === "function" ? value.bind(real) : value;
  },
});

export { schema };
