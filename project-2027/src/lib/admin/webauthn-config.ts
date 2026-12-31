import "server-only";
import { APP_NAME } from "@/lib/brand";
import { appUrl } from "@/lib/env";

export type RelyingParty = { id: string; origin: string; name: string };

/**
 * Identidade do site para as passkeys (RP ID e origem). Vem só da configuração do servidor
 * (APP_URL), nunca do cabeçalho Host do pedido, que quem ataca controla. As passkeys valem apenas
 * nesse endereço: se o domínio mudar, é preciso cadastrar os aparelhos de novo.
 */
export function relyingParty(): RelyingParty {
  const url = new URL(appUrl() ?? "http://localhost:3000");
  return { id: url.hostname, origin: url.origin, name: APP_NAME };
}
