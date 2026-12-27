import type { Pool, PoolClient } from "pg";
import { safeErrorMessage } from "@/lib/safe-log";

type ConnectCallback = (error: Error | undefined, client: PoolClient | undefined, done: (release?: Error | boolean) => void) => void;

/** Espera antes da segunda e da terceira tentativas. */
const PAUSES_MS = [150, 500];

/** Senha, permissão ou nome do banco errados: tentar de novo não muda a resposta. */
const isPermanent = (error: unknown) => /^(28|3D)/.test(String((error as { code?: unknown } | null)?.code ?? ""));

/**
 * Faz o conjunto de conexões não desistir na primeira falha. Abrir uma conexão pode falhar uma vez sem que haja nada
 * de errado: o banco está acordando, a rede piscou ou a hospedagem congelou o servidor no meio da abertura e, ao
 * voltar, a conexão já tinha vencido ("Authentication timed out"). Antes, isso virava uma tela de erro.
 *
 * Só a abertura é repetida. Nessa hora nenhuma consulta foi enviada, então nada pode ser gravado em dobro. Depois
 * que a conexão existe, um erro segue adiante como sempre.
 *
 * Muda só o `connect` do próprio objeto: numa classe nova, com o nome encurtado na compilação, o Drizzle poderia deixar
 * de reconhecer o conjunto de conexões e espalhar uma transação por várias delas.
 */
export function retryConnections<P extends Pool>(pool: P): P {
  const connect = pool.connect.bind(pool) as () => Promise<PoolClient>;
  const wholeWait = (pool.options.connectionTimeoutMillis ?? Infinity) * 0.9;

  async function open(): Promise<PoolClient> {
    let timeouts = 0;
    for (let attempt = 0; ; attempt++) {
      const started = Date.now();
      try {
        const client = await connect();
        if (attempt > 0) console.warn(`[db] conexão aberta na ${attempt + 1}ª tentativa`);
        return client;
      } catch (error) {
        // Quem já esperou o tempo inteiro tenta só mais uma vez: com o banco fora do ar, a espera não triplica.
        if (Date.now() - started >= wholeWait) timeouts++;
        const pause = PAUSES_MS[attempt];
        if (pause === undefined || timeouts > 1 || pool.ending || isPermanent(error)) throw error;
        console.warn("[db] a conexão não abriu, tentando de novo:", safeErrorMessage(error));
        await new Promise((resolve) => setTimeout(resolve, pause));
      }
    }
  }

  pool.connect = ((callback?: ConnectCallback) => {
    const client = open();
    if (!callback) return client;
    client.then(
      (c) => callback(undefined, c, c.release),
      (error: Error) => callback(error, undefined, () => undefined),
    );
  }) as Pool["connect"];
  return pool;
}
