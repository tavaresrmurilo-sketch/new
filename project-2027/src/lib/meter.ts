import "server-only";
import { after } from "next/server";
import type { Pool, PoolClient } from "pg";
import { currentRequest } from "@/lib/host";
import { safeErrorMessage } from "@/lib/safe-log";

/**
 * Medidor do que o app gasta da hospedagem e do banco.
 *
 * Nos planos gratuitos, passar de um limite tira o app do ar, e nem a Vercel nem a Neon informam o app de quanto já
 * foi. Cada servidor conta os próprios pedidos, o processador, o tempo ligado, o que o banco enviou e por quanto tempo
 * ele ficou acordado, e soma tudo em `api_usage`. Quem compara com os limites é lib/admin/consumption.ts.
 *
 * A soma vai depois da resposta, no máximo a cada 5 segundos, e só quando o banco acabou de ser usado: medir não atrasa
 * ninguém nem acorda o banco. O que um servidor contou e ainda não somou se perde quando a hospedagem o desliga, então
 * os números ficam um pouco abaixo dos reais. Os exatos estão nos painéis da Vercel e da Neon.
 */

const SAVE_EVERY_MS = 5_000;
/** O banco dorme 5 minutos depois da última consulta; medido, leva de 319 a 337 segundos. */
const AWAKE_SECONDS = 320;
/** Um pedido aberto há mais tempo que isto não terminou direito: o plano encerra todos antes. */
const LONGEST_REQUEST_MS = 300_000;
/** Quem liga o servidor é o primeiro pedido, e o tempo de ligar conta. Mais que isto, ele já estava pronto antes. */
const LONGEST_START_MS = 5_000;

type Meter = {
  calls: number;
  onMs: number;
  /** O que já foi somado, das medidas que só crescem. */
  savedCpuMs: number;
  savedBytes: number;
  /** Bytes das conexões que já fecharam. */
  closedBytes: number;
  clients: Set<PoolClient>;
  pool: Pool | null;
  /** Pedidos já contados (os últimos) e os que ainda não terminaram. */
  counted: Set<unknown>;
  open: Map<unknown, number>;
  lastEvent: number;
  lastSave: number;
  lastQuery: number;
};

// Um por servidor: as telas, as rotas e a inicialização são compiladas à parte, cada uma com a sua cópia deste arquivo.
const shared = globalThis as unknown as { __p27meter?: Meter };
const meter = (shared.__p27meter ??= {
  calls: 0,
  onMs: 0,
  savedCpuMs: 0,
  savedBytes: 0,
  closedBytes: 0,
  clients: new Set(),
  pool: null,
  counted: new Set(),
  open: new Map(),
  lastEvent: 0,
  lastSave: 0,
  lastQuery: 0,
});

const bytesOf = (client: PoolClient) => (client as unknown as { connection?: { stream?: { bytesRead?: number } } }).connection?.stream?.bytesRead ?? 0;

/** As conexões por onde passa tudo o que o banco envia. */
export function watchDatabase(pool: Pool): void {
  meter.pool = pool;
  pool.on("acquire", (client) => void meter.clients.add(client));
  pool.on("remove", (client) => {
    if (meter.clients.delete(client)) meter.closedBytes += bytesOf(client);
  });
}

/** Chamada a cada consulta: conta o pedido em andamento, uma vez só. */
export function noteQuery(): void {
  if (!process.env.VERCEL) return;
  meter.lastQuery = Date.now();
  countRequest();
}

/** Chamada a cada documento: antes da página passa a porta de entrada (middleware), que conta como outra chamada. */
export function noteDocument(): void {
  if (process.env.VERCEL && countRequest()) meter.calls++;
}

/** Soma o tempo desde o último começo ou fim de pedido, se havia algum em andamento. */
function advance(now: number): void {
  for (const [request, since] of meter.open) if (now - since > LONGEST_REQUEST_MS) meter.open.delete(request);
  if (meter.open.size > 0) meter.onMs += Math.max(0, now - meter.lastEvent);
  meter.lastEvent = now;
}

function countRequest(): boolean {
  const request = currentRequest();
  if (request === null) return false;
  if (meter.counted.has(request)) return true;
  if (meter.counted.size >= 200) meter.counted.delete(meter.counted.values().next().value);
  meter.counted.add(request);
  meter.calls++;
  const now = Date.now();
  const start = process.uptime() * 1000;
  if (meter.lastEvent === 0 && start < LONGEST_START_MS) meter.onMs += start;
  advance(now);
  meter.open.set(request, now);
  try {
    after(() => finish(request));
  } catch {
    // Sem como saber quando o pedido termina: conta a chamada, não o tempo.
    meter.open.delete(request);
  }
  return true;
}

/** Fim de um pedido, com a resposta já entregue. */
async function finish(request: unknown): Promise<void> {
  const now = Date.now();
  advance(now);
  meter.open.delete(request);
  if (!meter.pool || now - meter.lastSave < SAVE_EVERY_MS || now - meter.lastQuery > SAVE_EVERY_MS) return;
  meter.lastSave = now;
  await save(meter.pool).catch((err) => console.warn("[medidor]", safeErrorMessage(err)));
}

/**
 * Soma num comando só. `cron_locks` guarda até quando o banco fica acordado: cada soma empurra esse horário para a
 * frente, e só o que foi empurrado entra na conta. A trava nessa linha põe os servidores em fila.
 */
const SAVE = `
with antes as (select locked_until from cron_locks where job = 'banco' for update),
  relogio as (select date_trunc('second', clock_timestamp()) as agora),
  marca as (
    insert into cron_locks (job, locked_until) select 'banco', agora + interval '${AWAKE_SECONDS} seconds' from relogio left join antes on true
    on conflict (job) do update set locked_until = greatest(cron_locks.locked_until, excluded.locked_until)
  )
insert into api_usage (date, service, metric, value)
select (clock_timestamp() at time zone 'UTC')::date, item.service, item.metric, item.value from (
  select * from unnest($1::text[], $2::text[], $3::bigint[]) as medida(service, metric, value)
  union all
  select 'banco', 'segundos_ativos', extract(epoch from agora + interval '${AWAKE_SECONDS} seconds' - greatest(agora, (select locked_until from antes)))::bigint from relogio
) item
where item.value > 0
order by 2, 3
on conflict (date, service, metric) do update set value = api_usage.value + excluded.value`;

async function save(pool: Pool): Promise<void> {
  const { user, system } = process.cpuUsage();
  const now = { calls: meter.calls, onMs: Math.round(meter.onMs), cpuMs: Math.round((user + system) / 1000), bytes: [...meter.clients].reduce((total, client) => total + bytesOf(client), meter.closedBytes) };
  const rows = [
    ["vercel", "chamadas", now.calls],
    ["vercel", "ligado_ms", now.onMs],
    ["vercel", "cpu_ms", now.cpuMs - meter.savedCpuMs],
    ["banco", "bytes", now.bytes - meter.savedBytes],
  ] as const;
  await pool.query(SAVE, [rows.map((r) => r[0]), rows.map((r) => r[1]), rows.map((r) => r[2])]);
  // Só depois de gravado: se falhar, a próxima soma leva tudo. O que foi contado durante a gravação continua pendente.
  meter.calls -= now.calls;
  meter.onMs -= now.onMs;
  meter.savedCpuMs = now.cpuMs;
  meter.savedBytes = now.bytes;
}
