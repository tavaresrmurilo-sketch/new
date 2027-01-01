import "server-only";
import { headers } from "next/headers";
import { APP_NAME } from "@/lib/brand";
import { appUrl, formerAppUrl, requestAppUrl } from "@/lib/env";

export type RelyingParty = { id: string; origin: string; name: string };

/**
 * Identidade do site para as passkeys (RP ID e origem). Vem só da configuração do servidor (APP_URL e, depois
 * de uma troca de domínio, APP_URL_ANTERIOR): o cabeçalho Host, que quem ataca controla, só escolhe entre os
 * dois. Cada passkey vale apenas no endereço em que foi cadastrada, e fica guardada com ele.
 */
export async function relyingParty(): Promise<RelyingParty> {
  const base = formerAppUrl() ? requestAppUrl((await headers()).get("host")) : appUrl();
  const url = new URL(base ?? "http://localhost:3000");
  return { id: url.hostname, origin: url.origin, name: APP_NAME };
}
