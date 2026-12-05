import type { ZonedNow } from "@/lib/dates";
import type { AssistantActionView, Profile } from "@/lib/db/schema";

/** Dados de quem está conversando, disponíveis para as ferramentas. */
export type ToolContext = {
  userId: string;
  userName: string;
  profile: Profile;
  now: ZonedNow;
  today: string;
  conversationId: string;
};

export type ToolOutcome = { content: string; isError?: boolean; action?: AssistantActionView };

export type ChatTurn = { role: "user" | "assistant"; content: string };

export type StreamCallbacks = {
  onText: (delta: string) => void;
  onTool?: (name: string) => void;
  onAction?: (action: AssistantActionView) => void;
};

export type Engine = "anthropic" | "openai" | "local";

export type TurnResult = { text: string; actions: AssistantActionView[]; engine: Engine; notice?: string };
