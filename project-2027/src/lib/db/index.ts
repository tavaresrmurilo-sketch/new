import "server-only";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { noteQuery, watchDatabase } from "@/lib/meter";
import { noteWrite } from "@/lib/visits";
import { takePool } from "./connection";
import * as schema from "./schema";

export type Db = NodePgDatabase<typeof schema>;

/**
 * Banco de dados via node-postgres (TCP) — o mesmo driver em produção (Neon), nos testes e no
 * computador. Como as conexões sobrevivem às pausas do servidor na Vercel: ver reuse.ts.
 */
function createDb(): Db {
  const client = takePool();
  watchDatabase(client);
  const logQuery = (query: string) => {
    noteQuery();
    noteWrite(query);
  };
  return drizzle({ client, schema, logger: { logQuery } });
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
