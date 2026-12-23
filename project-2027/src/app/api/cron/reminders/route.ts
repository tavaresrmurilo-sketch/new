import { NextResponse } from "next/server";
import { cronAuthorized } from "@/lib/cron-auth";
import { runCronJob } from "@/lib/cron-lock";
import { recordComputeTime } from "@/lib/admin/compute";
import { checkIncidents } from "@/lib/admin/incidents";
import { markRunningRelease } from "@/lib/admin/releases";
import { syncEmailDeliveries } from "@/lib/email/provider-status";
import { runReminders } from "@/lib/reminders-runner";
import { safeErrorMessage } from "@/lib/safe-log";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Lembretes (agendador externo a cada 15 min). Com trava: chamadas simultâneas não rodam em dobro. */
async function handle(request: Request) {
  const auth = cronAuthorized(request);
  if (auth === "missing_secret") return NextResponse.json({ error: "CRON_SECRET não configurado." }, { status: 503 });
  if (auth === "denied") return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  const run = await runCronJob("lembretes", 90, async () => {
    // Uso do banco, entrega dos e-mails, monitoramento de incidentes e versão no ar: nunca atrapalham os lembretes.
    const [result, bancoDesde] = await Promise.all([runReminders(), recordComputeTime().catch((err) => (console.error("[banco] tempo de uso", safeErrorMessage(err)), null))]);
    const emails = await syncEmailDeliveries().catch((err) => (console.error("[email] entrega", safeErrorMessage(err)), null));
    const incidents = await checkIncidents().catch((err) => (console.error("[incidentes]", safeErrorMessage(err)), null));
    await markRunningRelease().catch(() => undefined);
    return { ...result, emails, incidents, bancoDesde };
  });
  if (!run.ran) return NextResponse.json({ ok: true, skipped: run.reason, at: new Date().toISOString() });
  return NextResponse.json({ ok: true, ...run.result, at: new Date().toISOString() });
}

export const GET = handle;
export const POST = handle;
