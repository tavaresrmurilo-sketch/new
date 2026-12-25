import { NextResponse } from "next/server";
import { cronAuthorized } from "@/lib/cron-auth";
import { runCronJob } from "@/lib/cron-lock";
import { checkIncidents } from "@/lib/admin/incidents";
import { markRunningRelease } from "@/lib/admin/releases";
import { refreshRanking } from "@/lib/data/points";
import { convertProtectedData } from "@/lib/data-crypto-job";
import { expirePremium } from "@/lib/monetization";
import { logError } from "@/lib/errors";
import { evaluateReferrals } from "@/lib/referrals";
import { dailyCleanup, runMorningDigest } from "@/lib/reminders-runner";
import { safeErrorMessage } from "@/lib/safe-log";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Cron diário (vercel.json): limpeza, resumo da manhã e convites. Com trava contra execução em dobro. */
async function handle(request: Request) {
  const auth = cronAuthorized(request);
  if (auth === "missing_secret") return NextResponse.json({ error: "CRON_SECRET não configurado." }, { status: 503 });
  if (auth === "denied") return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  const run = await runCronJob("diario", 120, async () => {
    await dailyCleanup();
    const digests = await runMorningDigest();
    // Convites pendentes: valem com uso real ou deixam de valer depois de 14 dias sem uso.
    const referrals = await evaluateReferrals();
    // Benefícios com prazo (teste gratuito, cupom) que venceram voltam para o Free.
    const expired = await expirePremium();
    // Ranking: pontos em dia para quem participa e saída de quem não pode mais participar.
    const ranking = await refreshRanking().catch(async (err) => (await logError("pontos", err), null));
    const incidents = await checkIncidents().catch((err) => (console.error("[incidentes]", safeErrorMessage(err)), null));
    await markRunningRelease().catch(() => undefined);
    // Cifra o que ainda estiver em texto comum (ou desfaz), conforme DATA_ENCRYPTION. Só contagens no resultado.
    const encryption = await convertProtectedData().catch(async (err) => (await logError("criptografia", err), null));
    if (encryption?.failed) await logError("criptografia", new Error(`${encryption.failed} valores não puderam ser conferidos e ficaram como estavam.`));
    return { digests, referrals, expired, ranking, incidents, encryption };
  });
  if (!run.ran) return NextResponse.json({ ok: true, skipped: run.reason, at: new Date().toISOString() });
  return NextResponse.json({ ok: true, ...run.result, at: new Date().toISOString() });
}

export const GET = handle;
export const POST = handle;
