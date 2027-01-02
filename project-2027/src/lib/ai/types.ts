import type { ZonedNow } from "@/lib/dates";
import type { AssistantActionView, Profile } from "@/lib/db/schema";

/** Dados de quem está conversando, disponíveis para as ferramentas. */
export type ToolContext = {
  userId: string;
  /** Usado só nas respostas locais; nunca é enviado ao provedor de IA. */
  userName: string;
  profile: Profile;
  /** Idade completa (null quando a data de nascimento não foi informada). */
  age: number | null;
  now: ZonedNow;
  today: string;
  conversationId: string;
  /** Lembranças que a própria pessoa confirmou (Ajustes › Assistente). */
  memories: string[];
  /** Começo de uma conversa longa, resumido, quando não cabe no histórico enviado à IA. */
  earlier?: string | null;
  /** O que as ferramentas devolvem vai para o provedor de IA externa (ausente no modo básico, que fica no app). */
  external?: boolean;
  /** O que a pessoa disse sobre o dia, para conferir a data que a IA propõe (ver said-day.ts). */
  saidDay?: string;
  /** Preenchido pelas ferramentas: o que a resposta usou. */
  used?: { google: boolean };
};

export type ToolOutcome = { content: string; isError?: boolean; action?: AssistantActionView };

export type ChatTurn = {
  role: "user" | "assistant";
  content: string;
  /** Propostas feitas nesta resposta e a situação delas agora (só para o app; não vai ao provedor). */
  proposals?: Array<Pick<AssistantActionView, "id" | "type" | "status">>;
  /** A resposta citou eventos do Google Agenda ("talvez": é de antes desse registro). */
  google?: "sim" | "talvez";
  /** O texto que vai ao provedor de IA quando esses eventos não podem sair do app. */
  withoutGoogle?: string;
};

export type StreamCallbacks = {
  onText: (delta: string) => void;
  onTool?: (name: string) => void;
  onAction?: (action: AssistantActionView) => void;
  /** Uma proposta de antes mudou de situação (trocada ou cancelada pela conversa). */
  onActionStatus?: (id: string, status: AssistantActionView["status"]) => void;
};

export type Engine = "anthropic" | "openai" | "cloudflare" | "local";

export type TurnResult = {
  text: string;
  actions: AssistantActionView[];
  engine: Engine;
  notice?: string;
  /** Resposta fixa de proteção (crise, dieta de risco…): não leva sugestões de próximos passos. */
  guarded?: boolean;
  /** Usou eventos do Google Agenda. */
  usedGoogle?: boolean;
};
