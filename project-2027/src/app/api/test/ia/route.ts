import { NextResponse, type NextRequest } from "next/server";
import { aiAdminStatus, runAiDiagnostic, type DiagnosticKind } from "@/lib/ai/diagnostic";
import { isRateLimited, recordAttempt } from "@/lib/auth/rate-limit";
import { safeEqual } from "@/lib/crypto";
import { e2eOutboxSecret } from "@/lib/env";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

function authorized(request: NextRequest): boolean | null {
  const secret = e2eOutboxSecret();
  if (!secret) return null;
  const header = request.headers.get("authorization") ?? "";
  const given = header.startsWith("Bearer ") ? header.slice(7) : "";
  return Boolean(given) && safeEqual(given, secret);
}

/** Situação para conferência: só números e indicadores (nunca o token, a conta ou conversas). */
async function summary() {
  const s = await aiAdminStatus();
  return {
    configured: s.configured,
    provider: s.provider,
    model: s.model,
    publicEnabled: s.publicEnabled,
    setup: s.setup,
    limits: s.limits,
    today: s.today,
    // Últimos diagnósticos (só resultados com dados fictícios e números), para conferir um teste
    // longo mesmo quando a conexão de quem pediu caiu antes do fim.
    recent: s.recent.map((d) => ({ createdAt: d.createdAt, kind: d.kind, source: d.source, ok: d.ok, neurons: d.neurons, steps: d.steps })),
  };
}

const RULES: Record<Exclude<DiagnosticKind, "conexao">, { max: number; minutes: number }> = {
  rapido: { max: 20, minutes: 24 * 60 },
  completo: { max: 3, minutes: 24 * 60 },
};

/**
 * Diagnóstico da IA externa para os testes do app publicado (administração autorizada pelo
 * segredo E2E_OUTBOX_SECRET; sem ele, 404). GET devolve a situação e, com ?verificar=conexao,
 * confere token e modelo sem gastar cota. POST {"tipo":"rapido"|"completo"} faz o teste real
 * com dados fictícios (pessoa e imagens geradas para o teste), com os mesmos limites do painel.
 */
export async function GET(request: NextRequest) {
  const ok = authorized(request);
  if (ok === null) return new NextResponse(null, { status: 404 });
  if (!ok) return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  const connection = request.nextUrl.searchParams.get("verificar") === "conexao" ? await runAiDiagnostic("conexao", "api") : undefined;
  return NextResponse.json({ ...(await summary()), ...(connection ? { connection } : {}), at: new Date().toISOString() });
}

export async function POST(request: NextRequest) {
  const ok = authorized(request);
  if (ok === null) return new NextResponse(null, { status: 404 });
  if (!ok) return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  const body = (await request.json().catch(() => null)) as { tipo?: unknown } | null;
  const kind = body?.tipo === "completo" ? "completo" : body?.tipo === "rapido" ? "rapido" : null;
  if (!kind) return NextResponse.json({ error: "Informe tipo: rapido ou completo." }, { status: 400 });
  const key = `ia-diagnostico:${kind}`;
  if (await isRateLimited(key, RULES[kind].max, RULES[kind].minutes, { success: true })) {
    return NextResponse.json({ error: "Limite diário de diagnósticos atingido (eles usam a cota gratuita)." }, { status: 429 });
  }
  await recordAttempt(key, true);
  const result = await runAiDiagnostic(kind, "api");
  return NextResponse.json({ result, status: await summary() });
}
