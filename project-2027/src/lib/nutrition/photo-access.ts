import "server-only";
import { assistantMode } from "@/lib/ai/engine";
import type { Profile } from "@/lib/db/schema";
import { isEnabled } from "@/lib/flags";

/**
 * Por que a identificação por foto não está disponível para esta pessoa (null quando está). Usa as
 * mesmas regras da IA do assistente: provedor configurado, maior de 18 anos, IA ativada e
 * consentimento para enviar dados ao provedor.
 */
export async function photoBlocker(profile: Pick<Profile, "aiEnabled" | "aiConsentAt" | "aiConsentProvider">, age: number | null): Promise<string | null> {
  if (!(await isEnabled("foto_alimentos"))) return "A identificação por foto está desativada no momento.";
  const mode = await assistantMode(profile, age);
  if (mode.mode === "ia") return null;
  switch (mode.reason) {
    case "sem_chave":
      return "A identificação por foto precisa de um provedor de IA configurado no servidor.";
    case "idade":
      return "A identificação por foto é só para maiores de 18 anos.";
    case "nao_liberada":
      return "A identificação por foto com IA ainda não foi liberada. Registre os alimentos pela busca ou pelo código de barras.";
    case "desativado":
      return "Ative o uso de IA em Ajustes › Assistente para usar a foto.";
    default:
      return "Para usar a foto, autorize o envio de dados ao provedor de IA em Ajustes › Assistente.";
  }
}
