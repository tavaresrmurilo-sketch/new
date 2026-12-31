import { APP_NAME } from "@/lib/brand";

/** Regras puras das passkeys (nomes, provedores e textos de erro), sem acesso ao banco. */

/**
 * Gerenciador de passkeys pelo identificador público do modelo (AAGUID), da lista mantida em
 * github.com/passkeydeveloper/passkey-authenticator-aaguids. É só um rótulo para a pessoa
 * reconhecer o aparelho: não entra em nenhuma decisão de segurança.
 */
const PROVIDERS: Record<string, string> = {
  "fbfc3007-154e-4ecc-8c0b-6e020557d7bd": "Senhas da Apple (iCloud)",
  "dd4ec289-e01d-41c9-bb89-70fa845d4bf2": "Senhas da Apple (iCloud, gerenciado)",
  "ea9b8d66-4d01-1d21-3ce4-b6b48cb575d4": "Gerenciador de senhas do Google",
  "53414d53-554e-4700-0000-000000000000": "Samsung Pass",
  "08987058-cadc-4b81-b6e1-30de50dcbe96": "Windows Hello",
  "9ddd1817-af5a-4672-a2b9-3e3dd95000a9": "Windows Hello",
  "6028b017-b1d4-4c02-b4b3-afcdafc96bb2": "Windows Hello",
  "adce0002-35bc-c60a-648b-0b25f1f05503": "Chrome no Mac",
  "771b48fd-d3d4-4f74-9232-fc157ab0507a": "Edge no Mac",
  "bada5566-a7aa-401f-bd96-45619a55120d": "1Password",
  "d548826e-79b4-db40-a3d8-11116f7e8349": "Bitwarden",
  "531126d6-e717-415c-9320-3d9aa6981239": "Dashlane",
  "50726f74-6f6e-5061-7373-50726f746f6e": "Proton Pass",
  "b84e4048-15dc-4dd0-8640-f4f60813c8af": "NordPass",
  "0ea242b4-43c4-4a1b-8b17-dd6d0b6baec6": "Keeper",
};

export function passkeyProvider(aaguid: string | null | undefined): string | null {
  return aaguid ? (PROVIDERS[aaguid.toLowerCase()] ?? null) : null;
}

export const PASSKEY_LABEL_MAX = 40;

/** Nome do aparelho escolhido pela pessoa: uma linha curta, sem caracteres de controle. */
export function passkeyLabel(raw: unknown, fallback = "Meu aparelho"): string {
  const clean = String(raw ?? "")
    .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, PASSKEY_LABEL_MAX)
    .trim();
  return clean || fallback;
}

/** Sugestão de nome a partir do navegador ("iPhone", "Samsung", "Windows"...). */
export function suggestedLabel(userAgent: string): string {
  if (/iPhone/.test(userAgent)) return "iPhone";
  if (/iPad/.test(userAgent)) return "iPad";
  if (/SamsungBrowser|SM-[A-Z]\d/.test(userAgent)) return "Samsung";
  if (/Android/.test(userAgent)) return "Android";
  if (/Windows/.test(userAgent)) return "Computador Windows";
  if (/Mac OS X|Macintosh/.test(userAgent)) return "Mac";
  return "Meu aparelho";
}

/** Erros do navegador durante a passkey, em português e sem termos técnicos. */
export function ceremonyError(name: string | undefined, purpose: "cadastro" | "verificacao"): string {
  switch (name) {
    case "NotAllowedError":
    case "AbortError":
      return purpose === "cadastro" ? "O cadastro foi cancelado ou o tempo acabou. Toque no botão para tentar de novo." : "A verificação foi cancelada ou o tempo acabou. Toque em “Verificar identidade” para tentar de novo.";
    case "InvalidStateError":
      return purpose === "cadastro"
        ? "Este aparelho já está cadastrado. Uma passkey sincronizada (pelo iCloud ou pelo Google, por exemplo) vale em todos os aparelhos da mesma conta."
        : "Este aparelho não reconheceu a passkey. Use outra forma de verificação.";
    case "NotSupportedError":
    case "ConstraintError":
      return "Este aparelho não tem uma forma de verificação compatível. Ative o Face ID, a digital ou o bloqueio de tela, ou use outra forma.";
    case "SecurityError":
      return `Abra o painel pelo endereço oficial do ${APP_NAME} para usar a passkey.`;
    default:
      return "Não foi possível usar a passkey agora. Tente de novo ou use outra forma de verificação.";
  }
}
