import "server-only";
import type { Profile } from "@/lib/db/schema";
import { aiConfig, type AiProviderName } from "@/lib/env";
import { isEnabled } from "@/lib/flags";
import { ADULT_AGE } from "@/lib/profile-options";

// Separado do assistente em si (engine.ts) porque várias telas só precisam saber o modo: assim elas não carregam
// a IA inteira a cada vez que o servidor liga.

export type AssistantMode =
  | { mode: "ia"; provider: AiProviderName; model: string }
  | { mode: "basico"; reason: "sem_chave" | "nao_liberada" | "desativado" | "idade" | "sem_consentimento" };

/** Nome do provedor para as telas e para o aviso de privacidade. */
export const PROVIDER_LABEL: Record<AiProviderName, string> = {
  anthropic: "Anthropic (Claude)",
  openai: "compatível com OpenAI",
  cloudflare: "Cloudflare Workers AI",
};

/**
 * Como o assistente vai responder para esta pessoa (sem expor a chave). A IA externa só é usada
 * quando a administração a libera para o público (chave "ia_externa" do painel, desligada por
 * padrão), por maiores de 18 anos que consentiram com o envio dos dados para aquele provedor
 * (regras do provedor e LGPD). Nos demais casos, o modo básico responde dentro do app, sem
 * enviar nada para fora.
 */
export async function assistantMode(profile: Pick<Profile, "aiEnabled" | "aiConsentAt" | "aiConsentProvider">, age: number | null): Promise<AssistantMode> {
  const config = aiConfig();
  if (!config) return { mode: "basico", reason: "sem_chave" };
  if (age === null || age < ADULT_AGE) return { mode: "basico", reason: "idade" };
  if (!(await isEnabled("ia_externa"))) return { mode: "basico", reason: "nao_liberada" };
  if (!profile.aiEnabled) return { mode: "basico", reason: "desativado" };
  // O consentimento vale para o provedor informado na hora: trocar de provedor pede um novo.
  if (!profile.aiConsentAt || profile.aiConsentProvider !== config.provider) return { mode: "basico", reason: "sem_consentimento" };
  return { mode: "ia", provider: config.provider, model: config.model };
}
