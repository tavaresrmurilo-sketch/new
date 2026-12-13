import "server-only";
import { headers } from "next/headers";
import { safeEqual } from "@/lib/crypto";
import { isTestRecipient } from "@/lib/email/send";
import { e2eOutboxSecret } from "@/lib/env";

/** Cabeçalho que os testes automáticos enviam com o segredo E2E_OUTBOX_SECRET. */
export const E2E_KEY_HEADER = "x-e2e-key";

/**
 * Conta de teste: e-mail de domínio reservado a testes (example.com, .test...), que nunca recebe
 * e-mail de verdade. Fica marcada no banco e fora das métricas do painel.
 */
export function isTestAccountEmail(email: string): boolean {
  return isTestRecipient(email);
}

/**
 * Cadastro feito pelos testes automáticos contra o servidor: e-mail de teste E o segredo
 * E2E_OUTBOX_SECRET no cabeçalho. Só nesse caso o limite de cadastros por rede é dispensado
 * (cada execução dos testes cria uma conta e a exclui no fim). Sem o segredo configurado, nunca.
 */
export async function isAutomatedTestSignup(email: string): Promise<boolean> {
  const secret = e2eOutboxSecret();
  if (!secret || !isTestAccountEmail(email)) return false;
  const given = (await headers()).get(E2E_KEY_HEADER) ?? "";
  return given.length > 0 && safeEqual(given, secret);
}
