import "server-only";
import { after } from "next/server";
import { logError } from "@/lib/errors";

/**
 * Roda depois de a resposta sair. Para o que não pode atrasar a pessoa nem revelar, pelo tempo de
 * resposta, se algo foi feito (ex.: se havia uma conta para receber o e-mail). Uma falha aqui fica
 * registrada e nunca desfaz a ação principal.
 */
export function afterResponse(scope: string, task: () => Promise<unknown>): void {
  const run = async () => {
    try {
      await task();
    } catch (error) {
      await logError(scope, error);
    }
  };
  try {
    after(run);
  } catch {
    // Fora de uma requisição (scripts): roda já.
    void run();
  }
}
