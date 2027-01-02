import type { Pool, PoolClient } from "pg";

/** Quanto esperar por uma conexão guardada. Com o banco na mesma região, a resposta vem em 1 ou 2 ms. */
const ANSWER_LIMIT_MS = 800;
/** Sem saber qual é o pedido, não há como saber se houve pausa: parada há mais tempo que isto, a conexão é conferida. */
const TRUSTED_IDLE_MS = 1_000;

type LastUse = { request: unknown; at: number; losses: number };

/** A conexão ainda responde? */
async function answers(client: PoolClient): Promise<boolean> {
  // A queda também chega como evento; sem ninguém ouvindo, ela derrubaria o processo.
  const ignore = () => undefined;
  client.on("error", ignore);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<boolean>((resolve) => (timer = setTimeout(resolve, ANSWER_LIMIT_MS, false)));
  const alive = await Promise.race([client.query("select 1").then(() => true, () => false), late]);
  clearTimeout(timer);
  if (alive) client.removeListener("error", ignore);
  return alive;
}

/**
 * Deixa as conexões atravessarem a pausa do servidor.
 *
 * A hospedagem congela o servidor quando o último pedido termina e o acorda no seguinte. Uma conexão guardada pode cair
 * nesse meio-tempo, e por isso o app fechava todas antes da pausa: a cada pedido ficava mais 5 s ligado, só esperando,
 * e no pedido seguinte gastava quase tanto processador para abrir conexões quanto para montar a tela. Agora elas
 * continuam abertas. No primeiro uso em cada pedido, a conexão responde a um "select 1"; se não responder, é trocada
 * antes de qualquer consulta de verdade sair. Assim uma conexão caída nunca vira erro na tela nem gravação em dobro.
 *
 * `currentRequest` identifica o pedido em andamento (`null` se não houver como saber). No meio de um pedido não há pausa.
 */
export function checkBeforeReuse<P extends Pool>(pool: P, currentRequest: () => unknown): P {
  const connect = pool.connect.bind(pool) as () => Promise<PoolClient>;
  const lastUse = new WeakMap<PoolClient, LastUse>();
  /** Sobe a cada conexão achada caída: as outras paradas desde antes caíram junto e são trocadas sem esperar por elas. */
  let losses = 0;

  async function take(): Promise<PoolClient> {
    const request = currentRequest();
    for (;;) {
      const client = await connect();
      const last = lastUse.get(client);
      const trusted = !last || (request === null ? Date.now() - last.at < TRUSTED_IDLE_MS : last.request === request);
      if (trusted || (last.losses === losses && (await answers(client)))) {
        lastUse.set(client, { request, at: Date.now(), losses });
        return client;
      }
      if (last.losses === losses) losses++;
      client.release(new Error("a conexão guardada não respondeu"));
    }
  }

  pool.connect = take as Pool["connect"];
  return pool;
}

type HostContext = { deadline?: string | number | Date };

/**
 * O pedido em andamento, como a hospedagem o identifica: pelo prazo dele, que é contado do instante em que começou.
 * É o mesmo lugar que `attachDatabasePool` e `getDeadline` (@vercel/functions) consultam.
 */
export function currentRequest(): unknown {
  const host = (globalThis as { [key: symbol]: { get?: () => HostContext | undefined } | undefined })[Symbol.for("@vercel/request-context")];
  const context = host?.get?.();
  if (!context) return null;
  const deadline = context.deadline === undefined ? NaN : new Date(context.deadline).getTime();
  if (!Number.isNaN(deadline)) return deadline;
  return host?.get?.() === context ? context : null;
}
