/** Falha da IA com uma mensagem escrita para a pessoa ler. */
export class AiMessageError extends Error {}

/** O que mostrar na tela. Erros do banco, da rede e do provedor trazem detalhes técnicos: vão só para o registro. */
export function aiErrorMessage(error: unknown, fallback: string): string {
  return error instanceof AiMessageError ? error.message : fallback;
}
