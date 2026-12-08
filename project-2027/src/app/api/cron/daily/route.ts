import { NextResponse } from "next/server";
import { cronAuthorized } from "@/lib/cron-auth";
import { dailyCleanup, runMorningDigest } from "@/lib/reminders-runner";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Cron diário (vercel.json): limpeza e resumo da manhã. */
async function handle(request: Request) {
  const auth = cronAuthorized(request);
  if (auth === "missing_secret") return NextResponse.json({ error: "CRON_SECRET não configurado." }, { status: 503 });
  if (auth === "denied") return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  await dailyCleanup();
  const digests = await runMorningDigest();
  return NextResponse.json({ ok: true, digests, at: new Date().toISOString() });
}

export const GET = handle;
export const POST = handle;
