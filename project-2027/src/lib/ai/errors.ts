/** Falha da IA com uma mensagem escrita para a pessoa ler. */
export class AiMessageError extends Error {}

/** Falha numa volta da conversa com o provedor. `emittedText`: parte da resposta já tinha aparecido. */
export class AiTurnError extends Error {
  constructor(
    readonly kind: "auth" | "rate_limit" | "bad_request" | "unavailable",
    message: string,
    readonly emittedText: boolean,
  ) {
    super(message);
  }
}

/** O que mostrar na tela. Erros do banco, da rede e do provedor trazem detalhes técnicos: vão só para o registro. */
export function aiErrorMessage(error: unknown, fallback: string): string {
  return error instanceof AiMessageError ? error.message : fallback;
}
