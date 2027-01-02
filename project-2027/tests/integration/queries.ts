import { vi } from "vitest";
import { getDb } from "@/lib/db";

/** Comandos enviados ao banco enquanto `run` acontece (os de dentro de uma transação contam como um só). */
export async function queriesOf<T>(run: () => Promise<T>): Promise<{ result: T; queries: string[] }> {
  const pool = (getDb() as unknown as { $client: { query: (...args: unknown[]) => unknown } }).$client;
  const queries: string[] = [];
  const send = pool.query.bind(pool);
  const spy = vi.spyOn(pool, "query").mockImplementation((...args) => {
    queries.push((args[0] as { text?: string }).text ?? String(args[0]));
    return send(...args);
  });
  try {
    return { result: await run(), queries };
  } finally {
    spy.mockRestore();
  }
}
