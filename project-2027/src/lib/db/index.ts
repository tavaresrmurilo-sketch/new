import "server-only";
import { neonConfig, Pool as NeonPool } from "@neondatabase/serverless";
import { drizzle as drizzleNeon } from "drizzle-orm/neon-serverless";
import { drizzle as drizzlePg, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool as PgPool } from "pg";
import ws from "ws";
import { databaseUrl } from "@/lib/env";
import * as schema from "./schema";

export type Db = NodePgDatabase<typeof schema>;

/**
 * Banco de dados: Neon (driver serverless via WebSocket, com suporte a transações) quando a
 * URL aponta para neon.tech; caso contrário, node-postgres (PostgreSQL local, CI e testes).
 * As duas variantes expõem a mesma API do Drizzle.
 */
function createDb(): Db {
  const url = databaseUrl();
  const isNeon = /\.neon\.tech|neon\.build/i.test(url);
  if (isNeon) {
    neonConfig.webSocketConstructor = ws;
    const pool = new NeonPool({ connectionString: url, max: 5 });
    return drizzleNeon({ client: pool, schema }) as unknown as Db;
  }
  const pool = new PgPool({ connectionString: url, max: 10 });
  return drizzlePg({ client: pool, schema });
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
