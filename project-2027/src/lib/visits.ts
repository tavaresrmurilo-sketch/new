import "server-only";
import { keepServerOn } from "@/lib/host";

/**
 * Visitas do agendador que não acordam o banco.
 *
 * O plano gratuito conta as horas em que o banco fica acordado, e ele só dorme depois de 5 minutos sem uso. O agendador
 * passa a cada 15 minutos, mas na maior parte das vezes não há nada a enviar. Por isso a visita que vai ao banco anota
 * até quando nada vence, e as seguintes só conferem a anotação. Uma gravação que possa antecipar um aviso (uma tarefa
 * nova, outro horário, mais um aparelho) ou que o monitoramento precise ver (um erro, por exemplo) desfaz a anotação.
 *
 * As anotações ficam na memória compartilhada da hospedagem, que pode sumir a qualquer momento: na dúvida, a visita vai
 * ao banco. Cada publicação começa sem anotação nenhuma.
 */

/** Cada servidor anota uma mudança no máximo a cada 5 minutos. */
const MARK_EVERY_MS = 5 * 60_000;
/** Uma mudança anotada até este tempo antes de a visita ler o banco pode ter vindo acompanhada de outra que ela não viu. */
const MARGIN_MS = MARK_EVERY_MS + 2 * 60_000;
const DAY_SECONDS = 86_400;

const QUIET = "nada_ate";
const CHANGED = "mudou";
const PASSED = "passou";

type Quiet = { until: number; readAt: number };

/** A memória compartilhada entre os servidores. Nula fora da hospedagem. */
async function shared() {
  if (!process.env.VERCEL) return null;
  // Só quem usa carrega: a parte principal do pacote traz ferramentas que o app não usa.
  const { getCache } = await import("@vercel/functions");
  return getCache({ namespace: `visitas-${process.env.VERCEL_DEPLOYMENT_ID ?? process.env.VERCEL_GIT_COMMIT_SHA ?? ""}` });
}

export type Visit = {
  /** Nada vence até lá: a visita não precisa do banco. */
  quietUntil: Date | null;
  /** No fim de uma visita que foi ao banco: até quando nada vence (nulo: a próxima também precisa ir). */
  done: (next: Date | null) => Promise<void>;
};

/** Começa uma visita. Precisa vir antes de qualquer leitura do banco: o que mudar depois daqui é da próxima. */
export async function startVisit(now = new Date()): Promise<Visit> {
  const cache = await shared();
  if (!cache) return { quietUntil: null, done: async () => undefined };
  const readAt = now.getTime();
  const [note, changed] = await Promise.all([cache.get(QUIET) as Promise<Quiet | null>, cache.get(CHANGED) as Promise<number | null>]);
  if (note && typeof changed === "number" && readAt < note.until && changed < note.readAt - MARGIN_MS) {
    await cache.set(PASSED, readAt, { ttl: DAY_SECONDS });
    return { quietUntil: new Date(note.until), done: async () => undefined };
  }
  // A anotação de mudança sumiu: não dá para saber o que houve, e a próxima visita também vai ao banco.
  if (typeof changed !== "number") await cache.set(CHANGED, readAt, { ttl: 30 * DAY_SECONDS });
  return {
    quietUntil: null,
    done: async (next) => {
      const seconds = next ? Math.ceil((next.getTime() - Date.now()) / 1000) : 0;
      if (seconds > 0) await cache.set(QUIET, { until: next!.getTime(), readAt } satisfies Quiet, { ttl: seconds });
      else if (note) await cache.delete(QUIET);
    },
  };
}

/** Tabelas de onde saem os horários dos avisos (reminders-data.ts) e os registros que o monitoramento confere. */
const MATTERS = /^\s*(?:(?:insert into|update) "(?:profiles|events|tasks|workout_plans|snoozed_reminders)"|insert into "(?:push_subscriptions|email_log|error_log|admin_audit_log)")/;

let markedAt = 0;

/** Chamada a cada comando enviado ao banco: anota se ele muda o que a próxima visita tem a fazer. */
export function noteWrite(query: string): void {
  if (!process.env.VERCEL || !MATTERS.test(query)) return;
  const now = Date.now();
  if (now - markedAt < MARK_EVERY_MS) return;
  markedAt = now;
  keepServerOn(mark(now));
}

async function mark(at: number): Promise<void> {
  try {
    const cache = await shared();
    // A memória não avisa quando uma gravação falha: confere e tenta mais uma vez.
    for (let attempt = 0; attempt < 2; attempt++) {
      await cache?.set(CHANGED, at, { ttl: 30 * DAY_SECONDS });
      if (((await cache?.get(CHANGED)) as number | null | undefined ?? 0) >= at) return;
    }
  } catch {
    // Sem a memória, as visitas também não acham a anotação e vão ao banco.
  }
  markedAt = 0;
}

/**
 * Última passagem do agendador, contando as visitas que não precisaram do banco. Sem a memória, vale o que a última
 * visita completa previu: até o próximo horário, o silêncio era esperado.
 */
export async function lastPass(run: { startedAt: Date; details: Record<string, unknown> } | null, now = new Date()): Promise<Date | null> {
  if (!run) return null;
  const passed = (await (await shared())?.get(PASSED).catch(() => null)) as number | null | undefined;
  const planned = typeof run.details.next === "string" ? Math.min(Date.parse(run.details.next), now.getTime()) : 0;
  return new Date(Math.max(run.startedAt.getTime(), passed || planned || 0));
}
