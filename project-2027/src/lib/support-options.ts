/** Opções da central de suporte (módulo puro, usado nas telas e no servidor). */

export const SUPPORT_KINDS = {
  duvida: { label: "Dúvida", hint: "Não sei como fazer algo no app." },
  problema: { label: "Problema", hint: "Algo não funciona como deveria." },
  sugestao: { label: "Sugestão", hint: "Uma ideia de função ou melhoria." },
  elogio: { label: "Elogio", hint: "Algo de que você gostou." },
  denuncia: { label: "Denúncia", hint: "Algo que fere os direitos de uma criança ou de um adolescente, ou outro uso indevido do app." },
} as const;

export type SupportKind = keyof typeof SUPPORT_KINDS;

export const SUPPORT_STATUS = {
  aberto: { label: "Aguardando a equipe", tone: "warn" },
  respondido: { label: "Respondida", tone: "accent" },
  resolvido: { label: "Resolvida", tone: "ok" },
} as const;

export type SupportStatus = keyof typeof SUPPORT_STATUS;

/** Áreas do app (para saber onde a dúvida ou o problema aconteceu). */
export const SUPPORT_AREAS = {
  hoje: "Tela Hoje",
  treino: "Treino e fichas",
  nutricao: "Alimentação e receitas",
  agua: "Água",
  agenda: "Agenda, tarefas e hábitos",
  evolucao: "Evolução e conquistas",
  recuperacao: "Sono e recuperação",
  notificacoes: "Notificações e lembretes",
  assistente: "Assistente",
  conta: "Conta, senha e dados",
  instalacao: "Instalação do app",
  outro: "Outro",
} as const;

export type SupportArea = keyof typeof SUPPORT_AREAS;

export const SUPPORT_LIMITS = {
  subjectMax: 120,
  bodyMin: 10,
  bodyMax: 3000,
  /** Novas solicitações por pessoa em 24 h. */
  ticketsPerDay: 5,
  /** Mensagens (respostas) por pessoa em 24 h. */
  messagesPerDay: 30,
  commentMax: 600,
} as const;

export function isSupportKind(v: unknown): v is SupportKind {
  return typeof v === "string" && Object.hasOwn(SUPPORT_KINDS, v);
}

export function isSupportStatus(v: unknown): v is SupportStatus {
  return typeof v === "string" && Object.hasOwn(SUPPORT_STATUS, v);
}

export function isSupportArea(v: unknown): v is SupportArea {
  return typeof v === "string" && Object.hasOwn(SUPPORT_AREAS, v);
}

/**
 * Resumo do aparelho a partir do navegador (ex.: "iPhone · Safari"), só com a permissão da
 * pessoa: ajuda a reproduzir problemas sem guardar o texto completo do navegador.
 */
export function describeDevice(userAgent: string | null | undefined): string | null {
  if (!userAgent) return null;
  const ua = userAgent;
  const system = /iPhone/.test(ua)
    ? "iPhone"
    : /iPad/.test(ua)
      ? "iPad"
      : /Android/.test(ua)
        ? "Android"
        : /Windows/.test(ua)
          ? "Windows"
          : /Mac OS X|Macintosh/.test(ua)
            ? "Mac"
            : /Linux/.test(ua)
              ? "Linux"
              : "Outro sistema";
  const version = /OS (\d+)[_.](\d+)/.exec(ua);
  const osVersion = (system === "iPhone" || system === "iPad") && version ? ` (iOS ${version[1]}.${version[2]})` : system === "Android" ? ((m) => (m ? ` (Android ${m[1]})` : ""))(/Android (\d+(?:\.\d+)?)/.exec(ua)) : "";
  const browser = /SamsungBrowser/.test(ua)
    ? "Samsung Internet"
    : /Edg\//.test(ua)
      ? "Edge"
      : /Firefox\/|FxiOS/.test(ua)
        ? "Firefox"
        : /CriOS|Chrome\//.test(ua)
          ? "Chrome"
          : /Safari\//.test(ua)
            ? "Safari"
            : "Outro navegador";
  return `${system}${osVersion} · ${browser}`;
}
