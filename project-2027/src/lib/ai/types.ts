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
};

export type ToolOutcome = { content: string; isError?: boolean; action?: AssistantActionView };

export type ChatTurn = { role: "user" | "assistant"; content: string };

export type StreamCallbacks = {
  onText: (delta: string) => void;
  onTool?: (name: string) => void;
  onAction?: (action: AssistantActionView) => void;
};

export type Engine = "anthropic" | "openai" | "cloudflare" | "local";

export type TurnResult = { text: string; actions: AssistantActionView[]; engine: Engine; notice?: string };
