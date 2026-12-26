import { History } from "lucide-react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SheetButton } from "@/components/ui/sheet";
import { getConversationMessages, listConversations, suggestionsAfter } from "@/lib/ai/engine";
import { assistantMode } from "@/lib/ai/mode";
import { firstSuggestions } from "@/lib/ai/labels";
import { getContext } from "@/lib/context";
import { getLoggedExercises } from "@/lib/data/training";
import { isEnabled } from "@/lib/flags";
import { relativeDayLabel, zonedNow } from "@/lib/dates";
import { AssistantChat } from "./assistant-chat";
import { ConversationList, type ConversationItem } from "./conversation-list";

export const metadata: Metadata = { title: "Assistente" };

/** Mensagens que bastam para saber o assunto e sugerir o próximo passo. */
const RECENT = 40;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function AssistantPage({ searchParams }: PageProps<"/assistente">) {
  const params = await searchParams;
  const c = typeof params.c === "string" && UUID.test(params.c) ? params.c : null;
  const q = typeof params.q === "string" ? params.q.slice(0, 500).trim() : "";
  const { user, profile, today, tz, age } = await getContext();
  if (!(await isEnabled("assistente"))) {
    return (
      <div className="max-w-xl">
        <h1 className="title text-[31px] leading-[1.08]">Assistente</h1>
        <p className="mt-4 rounded-2xl border border-line bg-surface px-4 py-3 text-sm text-muted" role="status">
          O assistente está temporariamente desativado. Os demais recursos do app funcionam normalmente.
        </p>
      </div>
    );
  }

  const conversations = await listConversations(user.id);
  if (c && !conversations.some((x) => x.id === c)) redirect("/assistente");
  const messages = c ? await getConversationMessages(user.id, c) : [];
  const next = suggestionsAfter(
    messages.slice(-RECENT).map((m) => ({ role: m.role, content: m.content, proposals: m.actions })),
    { today, age },
  );
  const [mode, logged] = await Promise.all([assistantMode(profile, age), messages.length ? [] : getLoggedExercises(user.id)]);
  const modeLabel =
    mode.mode === "ia"
      ? "IA conectada"
      : mode.reason === "nao_liberada"
        ? "Modo básico"
        : mode.reason === "desativado"
        ? "IA desativada · modo básico"
        : mode.reason === "sem_consentimento"
          ? "Modo básico · ative a IA em Ajustes"
          : mode.reason === "idade"
            ? "Modo básico (IA a partir de 18 anos)"
            : "Modo básico";

  const items: ConversationItem[] = conversations.map((x) => {
    const local = zonedNow(tz, x.updatedAt);
    return { id: x.id, title: x.title, when: `${relativeDayLabel(local.date, today)} · ${local.time}` };
  });

  return (
    // No celular, a caixa de mensagem descansa logo acima do menu, com conversa curta ou no fim de uma longa:
    // a tela inteira menos o alto com a marca (148 unidades) e o menu, sem a folga de baixo das outras telas.
    <div className="max-lg:-mb-16 max-lg:flex max-lg:min-h-[calc(100dvh-148*var(--u)-var(--nav-h)-env(safe-area-inset-top)-env(safe-area-inset-bottom))] max-lg:flex-col lg:grid lg:grid-cols-[minmax(0,1fr)_260px] lg:gap-8">
      <div className="min-w-0 max-lg:flex max-lg:flex-1 max-lg:flex-col">
        <div className="mb-2 flex items-center justify-between gap-3 lg:hidden">
          <p className="group-title">Assistente</p>
          <SheetButton title="Conversas" label="Histórico" icon={<History className="size-4" />} variant="ghost" size="sm">
            <ConversationList items={items} activeId={c} />
          </SheetButton>
        </div>
        <AssistantChat
          conversationId={c}
          initialMessages={messages}
          initialNext={next}
          suggestions={firstSuggestions(logged.find((e) => e.sessions > 1)?.name ?? null)}
          initialQuery={!c && q ? q : null}
          modeLabel={modeLabel}
          basic={mode.mode !== "ia"}
          firstName={user.name.split(" ")[0] ?? user.name}
        />
      </div>
      {/* Começa abaixo do eletrocardiograma do canto. */}
      <aside className="hidden pt-16 lg:block">
        <div className="sticky top-10">
          <p className="group-title mb-3">Conversas</p>
          <ConversationList items={items} activeId={c} />
        </div>
      </aside>
    </div>
  );
}
