import type { Instrumentation } from "next";
import { DAILY_LIMIT_DIGEST } from "@/lib/limits";

/** Ao ligar o servidor: acorda o banco em paralelo com a carga do código (ver wakeDatabase). */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NEXT_PHASE === "phase-production-build") return;
  const { wakeDatabase } = await import("@/lib/db/connection");
  wakeDatabase();
}

/** Registra no painel administrativo os erros do servidor (sem dados pessoais). */
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  // Conta que passou do teto diário: já gerou o seu aviso (action-quota.ts).
  if ((error as { digest?: unknown } | null)?.digest === DAILY_LIMIT_DIGEST) return;
  const { logError } = await import("@/lib/errors");
  await logError(`${context.routeType}:${context.routerKind}`, error, request.path);
};
