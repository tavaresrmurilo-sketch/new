import { NextResponse } from "next/server";
import { cronAuthorized } from "@/lib/cron-auth";
import { runCronJob } from "@/lib/cron-lock";
import { recordComputeTime } from "@/lib/admin/compute";
import { checkIncidents } from "@/lib/admin/incidents";
import { markRunningRelease } from "@/lib/admin/releases";
import { syncEmailDeliveries } from "@/lib/email/provider-status";
import { runReminders } from "@/lib/reminders-runner";
import { safeErrorMessage } from "@/lib/safe-log";
import { startVisit } from "@/lib/visits";

export const dynamic = "force-dynamic";

/**
 * Lembretes (agendador externo a cada 15 min). Com trava: chamadas simultâneas não rodam em dobro. Quando nada vence, a
 * visita termina sem acordar o banco (lib/visits.ts).
 */
async function handle(request: Request) {
  const auth = cronAuthorized(request);
  if (auth === "missing_secret") return NextResponse.json({ error: "CRON_SECRET não configurado." }, { status: 503 });
  if (auth === "denied") return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  const at = new Date();
  const visit = await startVisit(at).catch((err) => (console.error("[visita]", safeErrorMessage(err)), null));
  if (visit?.quietUntil) return NextResponse.json({ ok: true, quiet: true, until: visit.quietUntil.toISOString(), at: at.toISOString() });
  const run = await runCronJob("lembretes", 90, async () => {
    // Uso do banco, entrega dos e-mails, monitoramento de incidentes e versão no ar: nunca atrapalham os lembretes.
    const [result, bancoDesde] = await Promise.all([runReminders(), recordComputeTime().catch((err) => (console.error("[banco] tempo de uso", safeErrorMessage(err)), null))]);
    const emails = await syncEmailDeliveries().catch((err) => (console.error("[email] entrega", safeErrorMessage(err)), null));
    const incidents = await checkIncidents().catch((err) => (console.error("[incidentes]", safeErrorMessage(err)), null));
    await markRunningRelease().catch(() => undefined);
    return { ...result, emails, incidents, bancoDesde, next: emails?.waiting || !incidents ? null : result.next };
  });
  if (!run.ran) return NextResponse.json({ ok: true, skipped: run.reason, at: at.toISOString() });
  await visit?.done(run.result.next).catch((err) => console.error("[visita]", safeErrorMessage(err)));
  return NextResponse.json({ ok: true, ...run.result, at: at.toISOString() });
}

export const GET = handle;
export const POST = handle;
