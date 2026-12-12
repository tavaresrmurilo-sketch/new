import type { Instrumentation } from "next";

/** Registra no painel administrativo os erros do servidor (sem dados pessoais). */
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { logError } = await import("@/lib/errors");
  await logError(`${context.routeType}:${context.routerKind}`, error, request.path);
};
