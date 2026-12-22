import type { Instrumentation } from "next";
import { DAILY_LIMIT_DIGEST } from "@/lib/limits";

/** Registra no painel administrativo os erros do servidor (sem dados pessoais). */
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  // Conta que passou do teto diário: já gerou o seu aviso (action-quota.ts).
  if ((error as { digest?: unknown } | null)?.digest === DAILY_LIMIT_DIGEST) return;
  const { logError } = await import("@/lib/errors");
  await logError(`${context.routeType}:${context.routerKind}`, error, request.path);
};
