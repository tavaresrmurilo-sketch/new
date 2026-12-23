import "server-only";
import { and, eq, lt } from "drizzle-orm";
import { db } from "@/lib/db";
import { cronLocks, cronRuns } from "@/lib/db/schema";
import { logError } from "@/lib/errors";
import { safeErrorMessage } from "@/lib/safe-log";

/**
 * Executa uma tarefa agendada com trava no banco: se o agendador chamar duas vezes ao mesmo
 * tempo (repetição, atraso), a segunda chamada não roda em dobro. Registra cada execução.
 */
export async function runCronJob<T extends Record<string, unknown>>(
  job: string,
  ttlSeconds: number,
  fn: () => Promise<T>,
): Promise<{ ran: true; result: T } | { ran: false; reason: "em_andamento" }> {
  const now = new Date();
  const until = new Date(now.getTime() + ttlSeconds * 1000);
  await db.insert(cronLocks).values({ job, lockedUntil: new Date(0) }).onConflictDoNothing();
  const claimed = await db
    .update(cronLocks)
    .set({ lockedUntil: until })
    .where(and(eq(cronLocks.job, job), lt(cronLocks.lockedUntil, now)))
    .returning({ job: cronLocks.job });
  if (claimed.length === 0) {
    await db.insert(cronRuns).values({ job, status: "ignorada", finishedAt: new Date(), durationMs: 0, details: { motivo: "execução anterior em andamento" } });
    return { ran: false, reason: "em_andamento" };
  }
  const [run] = await db.insert(cronRuns).values({ job, status: "rodando" }).returning({ id: cronRuns.id });
  const started = Date.now();
  try {
    const result = await fn();
    await db.update(cronRuns).set({ status: "ok", finishedAt: new Date(), durationMs: Date.now() - started, details: result }).where(eq(cronRuns.id, run.id));
    return { ran: true, result };
  } catch (error) {
    await db
      .update(cronRuns)
      .set({ status: "erro", finishedAt: new Date(), durationMs: Date.now() - started, details: { erro: safeErrorMessage(error).slice(0, 300) } })
      .where(eq(cronRuns.id, run.id));
    await logError(`cron:${job}`, error);
    throw error;
  } finally {
    await db.update(cronLocks).set({ lockedUntil: new Date(0) }).where(eq(cronLocks.job, job));
  }
}
