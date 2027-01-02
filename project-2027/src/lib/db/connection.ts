import "server-only";
// Só esta parte do pacote: a entrada principal traz junto ferramentas da hospedagem que o app não usa.
import { attachDatabasePool } from "@vercel/functions/db-connections";
import { Pool } from "pg";
import { databaseUrl } from "@/lib/env";
import { currentRequest } from "@/lib/host";
import { safeErrorMessage } from "@/lib/safe-log";
import { hasConnectionPooler, poolOptions } from "./pool";
import { retryConnections } from "./retry";
import { checkBeforeReuse } from "./reuse";

const early = globalThis as unknown as { __p27pool?: Pool };

function openPool(): Pool {
  const url = databaseUrl();
  const serverless = Boolean(process.env.VERCEL);
  const keepOpen = serverless && hasConnectionPooler(url);
  // Até 8 s por tentativa: sobra para um banco que demora a acordar e, se ele não responder nunca, a espera total é de 16 s.
  const base = new Pool({ ...poolOptions(url, { serverless, keepOpen }), connectionTimeoutMillis: 8_000 });
  const pool = retryConnections(keepOpen ? checkBeforeReuse(base, currentRequest) : base);
  // Conexão parada derrubada pelo servidor (ex.: Neon suspenso): o pool descarta o cliente.
  // Sem este ouvinte, o evento "error" derrubaria o processo.
  pool.on("error", (err) => console.warn("[db] conexão parada encerrada:", safeErrorMessage(err)));
  // O mesmo para a que cai no meio de uma transação. O erro chega a quem fez a consulta de qualquer forma.
  pool.on("connect", (client) => void client.on("error", () => undefined));
  if (serverless && !keepOpen) attachDatabasePool(pool);
  return pool;
}

/** As conexões do app: as que já foram abertas cedo (wakeDatabase) ou novas. */
export function takePool(): Pool {
  const pool = early.__p27pool ?? openPool();
  early.__p27pool = undefined;
  return pool;
}

/**
 * Abre a primeira conexão sem esperar por ela. Com o app parado há alguns minutos, o banco da Neon está
 * dormindo e leva de meio segundo a alguns segundos para acordar: começar enquanto o servidor ainda carrega
 * o código da tela tira essa espera de cima da primeira consulta.
 */
export function wakeDatabase(): void {
  try {
    early.__p27pool ??= openPool();
  } catch {
    return; // sem banco configurado: quem precisar dele recebe a mensagem certa
  }
  early.__p27pool
    .connect()
    .then((client) => client.release())
    .catch(() => undefined); // banco fora do ar: a primeira consulta recebe (e trata) o erro
}
