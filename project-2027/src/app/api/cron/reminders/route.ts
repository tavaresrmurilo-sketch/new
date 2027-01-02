import { NextResponse } from "next/server";
import { cronAuthorized } from "@/lib/cron-auth";
import { runCronJob } from "@/lib/cron-lock";
import { checkIncidents } from "@/lib/admin/incidents";
import { markRunningRelease } from "@/lib/admin/releases";
import { syncEmailDeliveries } from "@/lib/email/provider-status";
import { withinTime } from "@/lib/host";
import { runReminders } from "@/lib/reminders-runner";
import { safeErrorMessage } from "@/lib/safe-log";
import { startVisit } from "@/lib/visits";

export const dynamic = "force-dynamic";

/** O agendador encerra a conexão aos 30 segundos e conta como falha: com muita gente para avisar, a resposta sai antes do fim. */
const ANSWER_WITHIN_MS = 20_000;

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
  const work = async () => {
    // A trava dura o máximo que a hospedagem deixa um pedido rodar.
    const run = await runCronJob("lembretes", 300, async () => {
      const result = await runReminders();
      // Entrega dos e-mails, monitoramento de incidentes e versão no ar: nunca atrapalham os lembretes.
      const emails = await syncEmailDeliveries().catch((err) => (console.error("[email] entrega", safeErrorMessage(err)), null));
      const incidents = await checkIncidents().catch((err) => (console.error("[incidentes]", safeErrorMessage(err)), null));
      await markRunningRelease().catch(() => undefined);
      return { ...result, emails, incidents, next: emails?.waiting || !incidents ? null : result.next };
    });
    if (run.ran) await visit?.done(run.result.next).catch((err) => console.error("[visita]", safeErrorMessage(err)));
    return run;
  };
  const run = await withinTime(work(), ANSWER_WITHIN_MS);
  if (!run) return NextResponse.json({ ok: true, running: true, at: at.toISOString() }, { status: 202 });
  if (!run.ran) return NextResponse.json({ ok: true, skipped: run.reason, at: at.toISOString() });
  return NextResponse.json({ ok: true, ...run.result, at: at.toISOString() });
}

export const GET = handle;
export const POST = handle;
