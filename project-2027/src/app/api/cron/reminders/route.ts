import { NextResponse } from "next/server";
import { cronAuthorized } from "@/lib/cron-auth";
import { runCronJob } from "@/lib/cron-lock";
import { runReminders } from "@/lib/reminders-runner";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Lembretes (agendador externo a cada 15 min). Com trava: chamadas simultâneas não rodam em dobro. */
async function handle(request: Request) {
  const auth = cronAuthorized(request);
  if (auth === "missing_secret") return NextResponse.json({ error: "CRON_SECRET não configurado." }, { status: 503 });
  if (auth === "denied") return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  const run = await runCronJob("lembretes", 90, () => runReminders());
  if (!run.ran) return NextResponse.json({ ok: true, skipped: run.reason, at: new Date().toISOString() });
  return NextResponse.json({ ok: true, ...run.result, at: new Date().toISOString() });
}

export const GET = handle;
export const POST = handle;
