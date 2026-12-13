"use client";

import { AnimatePresence, m as motion } from "framer-motion";
import {
  ArrowUp,
  BedDouble,
  CalendarDays,
  CalendarPlus,
  Check,
  BellRing,
  Brain,
  ChefHat,
  CircleHelp,
  ClipboardList,
  Dumbbell,
  ListChecks,
  Mic,
  Refrigerator,
  ShoppingCart,
  Sparkles,
  TrendingUp,
  UtensilsCrossed,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { toast } from "sonner";
import { Markdown } from "@/components/assistant/markdown";
import { Spinner } from "@/components/ui/spinner";
import { noSubscribe, recognitionCtor, speechErrorMessage, type Recognition } from "@/lib/client/speech";
import { cn } from "@/lib/cn";
import type { AssistantActionView } from "@/lib/db/schema";
import { cancelAssistantAction, confirmAssistantAction } from "./actions";

export type ChatMessageView = {
  id: string;
  role: "user" | "assistant";
  content: string;
  engine: string | null;
  actions: AssistantActionView[];
  pending?: boolean;
};

const SUGGESTION_ICONS = [UtensilsCrossed, ChefHat, Dumbbell, CalendarDays, ListChecks, TrendingUp, CircleHelp, ClipboardList];

const ACTION_ICON: Record<string, typeof ListChecks> = {
  tarefa: ListChecks,
  compromisso: CalendarPlus,
  refeicao: UtensilsCrossed,
  compras: ShoppingCart,
  geladeira: Refrigerator,
  descanso: BedDouble,
  ficha: ClipboardList,
  rotina_treino: Dumbbell,
  lembretes: BellRing,
  memoria: Brain,
};

const STATUS_LABEL: Record<AssistantActionView["status"], string> = {
  pendente: "Aguardando sua confirmação",
  confirmada: "Feito",
  cancelada: "Cancelado",
  expirada: "Expirou",
  falhou: "Não foi possível concluir",
};

function ActionCard({ action, onChange }: { action: AssistantActionView; onChange: (a: AssistantActionView) => void }) {
  const [pending, startTransition] = useTransition();
  const Icon = ACTION_ICON[action.type] ?? Sparkles;
  const resolved = action.status !== "pendente";

  function run(kind: "confirm" | "cancel") {
    startTransition(async () => {
      try {
        const res = kind === "confirm" ? await confirmAssistantAction(action.id) : await cancelAssistantAction(action.id);
        if (!res.ok) {
          toast.error(res.error);
          if (/expirou/i.test(res.error)) onChange({ ...action, status: "expirada" });
          return;
        }
        onChange({ ...action, status: kind === "confirm" ? "confirmada" : "cancelada", result: res.message ?? action.result });
        if (kind === "confirm" && res.message) toast.success(res.message);
      } catch {
        toast.error("Não foi possível concluir. Verifique a conexão.");
      }
    });
  }

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className={cn(
        "overflow-hidden rounded-2xl border",
        action.status === "pendente" ? "border-accent-line bg-[linear-gradient(135deg,rgb(16_185_129/0.12),rgb(34_211_238/0.02))]" : "border-line bg-surface",
      )}
    >
      <div className="flex items-start gap-3 p-4">
        <span
          className={cn(
            "flex size-9 shrink-0 items-center justify-center rounded-xl",
            action.status === "confirmada" ? "bg-ok/15 text-ok" : action.status === "pendente" ? "bg-accent/20 text-accent-bright" : "bg-surface-3 text-dim",
          )}
        >
          {action.status === "confirmada" ? <Check className="size-4.5" strokeWidth={2.6} /> : <Icon className="size-4.5" />}
        </span>
        <div className="min-w-0 flex-1">
          <p className={cn("text-[14.5px] font-semibold leading-snug", resolved && action.status !== "confirmada" ? "text-muted line-through decoration-dim/60" : "text-fg")}>{action.summary}</p>
          {action.items && action.items.length > 0 && (
            <ul className="mt-2 flex flex-wrap gap-1.5">
              {action.items.slice(0, 20).map((item, i) => (
                <li key={i} className="rounded-full border border-line bg-surface-2 px-2.5 py-0.5 text-xs text-muted">
                  {item}
                </li>
              ))}
            </ul>
          )}
          <p className={cn("mt-1.5 text-xs", action.status === "confirmada" ? "text-ok" : action.status === "falhou" ? "text-danger" : "text-dim")}>
            {action.status === "confirmada" && action.result ? action.result : STATUS_LABEL[action.status]}
          </p>
        </div>
      </div>
      {action.status === "pendente" && (
        <div className="flex gap-2 border-t border-accent-line/60 px-4 py-3">
          <button
            type="button"
            disabled={pending}
            onClick={() => run("confirm")}
            className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-xl bg-accent text-[13px] font-semibold text-white transition-colors hover:bg-accent-deep disabled:opacity-50"
          >
            {pending ? <Spinner /> : <Check className="size-4" strokeWidth={2.6} />} Confirmar
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={() => run("cancel")}
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl px-4 text-[13px] font-semibold text-muted transition-colors hover:bg-surface-2 hover:text-fg disabled:opacity-50"
          >
            <X className="size-4" /> Cancelar
          </button>
        </div>
      )}
    </motion.div>
  );
}

function Thinking({ label }: { label: string | null }) {
  return (
    <div className="flex items-center gap-2.5 py-1 text-sm text-muted" role="status">
      <span className="flex gap-1" aria-hidden>
        {[0, 1, 2].map((i) => (
          <motion.span
            key={i}
            className="size-1.5 rounded-full bg-accent"
            animate={{ opacity: [0.25, 1, 0.25], y: [0, -2, 0] }}
            transition={{ duration: 1.1, repeat: Infinity, delay: i * 0.15 }}
          />
        ))}
      </span>
      {label ? `${label}…` : "Pensando…"}
    </div>
  );
}

/**
 * Ditado por voz: o texto aparece na caixa enquanto a pessoa fala e é enviado ao final.
 * Só aparece quando o navegador oferece reconhecimento de fala.
 */
function VoiceInputButton({ disabled, onInterim, onFinal }: { disabled: boolean; onInterim: (text: string) => void; onFinal: (text: string) => void }) {
  const supported = useSyncExternalStore(noSubscribe, () => recognitionCtor() !== null, () => false);
  const [listening, setListening] = useState(false);
  const rec = useRef<Recognition | null>(null);
  const handlers = useRef({ onInterim, onFinal });
  useEffect(() => {
    handlers.current = { onInterim, onFinal };
  });
  useEffect(() => () => rec.current?.stop(), []);

  if (!supported) return null;

  function toggle() {
    if (listening) {
      rec.current?.stop();
      return;
    }
    const Ctor = recognitionCtor();
    if (!Ctor) return;
    const r = new Ctor();
    r.lang = "pt-BR";
    r.interimResults = true;
    r.continuous = false;
    r.maxAlternatives = 1;
    let finalText = "";
    r.onresult = (e) => {
      let interim = "";
      finalText = "";
      for (let i = 0; i < e.results.length; i++) {
        const result = e.results[i];
        const text = result[0]?.transcript ?? "";
        if (result.isFinal) finalText += text;
        else interim += text;
      }
      handlers.current.onInterim(`${finalText}${interim}`.trim());
    };
    r.onerror = (e) => {
      const message = speechErrorMessage(e.error);
      if (message) toast.error(message);
    };
    r.onend = () => {
      setListening(false);
      const text = finalText.trim();
      finalText = "";
      rec.current = null;
      if (text) handlers.current.onFinal(text);
    };
    rec.current = r;
    setListening(true);
    try {
      r.start();
    } catch {
      setListening(false);
    }
  }

  return (
    <button
      type="button"
      onClick={toggle}
      disabled={disabled && !listening}
      aria-pressed={listening}
      aria-label={listening ? "Ouvindo… toque para parar" : "Falar com o assistente"}
      title={listening ? "Ouvindo… toque para parar" : "Falar"}
      className={cn(
        "flex size-11 shrink-0 items-center justify-center rounded-full transition-[background-color,color,opacity] disabled:opacity-35",
        listening ? "bg-accent text-white" : "text-muted hover:bg-surface-3 hover:text-fg",
      )}
    >
      <Mic className={cn("size-5", listening && "motion-safe:animate-pulse")} />
    </button>
  );
}

type Props = {
  conversationId: string | null;
  initialMessages: ChatMessageView[];
  suggestions: string[];
  initialQuery: string | null;
  modeLabel: string;
  basic: boolean;
  firstName: string;
};

export function AssistantChat({ conversationId: initialConversationId, initialMessages, suggestions, initialQuery, modeLabel, basic, firstName }: Props) {
  const router = useRouter();
  const [messages, setMessages] = useState<ChatMessageView[]>(initialMessages);
  const [conversationId, setConversationId] = useState(initialConversationId);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [activity, setActivity] = useState<string | null>(null);
  // Troca de conversa pelo histórico (ou "nova conversa"): recomeça o chat. Quando a própria
  // conversa recém-criada aparece na URL (?c=...), nada muda — o texto que está sendo digitado
  // e as mensagens na tela continuam onde estão.
  const [shownConversation, setShownConversation] = useState(initialConversationId);
  const [epoch, setEpoch] = useState(0);
  if (initialConversationId !== shownConversation) {
    setShownConversation(initialConversationId);
    if (initialConversationId !== conversationId) {
      setConversationId(initialConversationId);
      setMessages(initialMessages);
      setInput("");
      setActivity(null);
      setStreaming(false);
      setEpoch((e) => e + 1);
    }
  }
  // Resposta que ainda estava chegando quando outra conversa foi aberta: continua sendo
  // salva na conversa dela, mas não aparece na conversa nova.
  const epochRef = useRef(epoch);
  useEffect(() => {
    epochRef.current = epoch;
  }, [epoch]);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const sentInitial = useRef(false);
  const stickToBottom = useRef(true);

  useEffect(() => {
    const onScroll = () => {
      stickToBottom.current = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 240;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (stickToBottom.current) window.scrollTo({ top: document.documentElement.scrollHeight });
  }, [messages, activity]);

  function patchLast(update: (m: ChatMessageView) => ChatMessageView) {
    setMessages((list) => {
      const copy = list.slice();
      const index = copy.length - 1;
      if (index >= 0 && copy[index].role === "assistant") copy[index] = update(copy[index]);
      return copy;
    });
  }

  function updateAction(next: AssistantActionView) {
    setMessages((list) => list.map((m) => (m.actions.some((a) => a.id === next.id) ? { ...m, actions: m.actions.map((a) => (a.id === next.id ? next : a)) } : m)));
  }

  async function send(raw: string) {
    const text = raw.trim();
    if (!text || streaming) return;
    setInput("");
    setStreaming(true);
    setActivity(null);
    stickToBottom.current = true;
    const stamp = Date.now();
    setMessages((list) => [
      ...list,
      { id: `u-${stamp}`, role: "user", content: text, engine: null, actions: [] },
      { id: `a-${stamp}`, role: "assistant", content: "", engine: null, actions: [], pending: true },
    ]);

    let currentId = conversationId;
    const myEpoch = epochRef.current;
    const live = () => epochRef.current === myEpoch;
    try {
      const res = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: text, ...(currentId ? { conversationId: currentId } : {}) }),
      });
      if (!res.ok || !res.body) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        if (res.status === 401) router.push("/entrar");
        throw new Error(body?.error ?? "Não foi possível responder agora.");
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let finished = false;
      const handle = (block: string) => {
        let event = "message";
        let data = "";
        for (const line of block.split("\n")) {
          if (line.startsWith("event:")) event = line.slice(6).trim();
          else if (line.startsWith("data:")) data += line.slice(5).trim();
        }
        if (!data) return;
        const payload = JSON.parse(data);
        if (event === "conversation") {
          if (!currentId) {
            currentId = payload.id as string;
            setConversationId(currentId);
            window.history.replaceState(null, "", `/assistente?c=${currentId}`);
          }
        } else if (event === "text") {
          setActivity(null);
          patchLast((m) => ({ ...m, content: m.content + (payload.delta as string) }));
        } else if (event === "tool") {
          setActivity(payload.label as string);
        } else if (event === "action") {
          patchLast((m) => ({ ...m, actions: [...m.actions, payload as AssistantActionView] }));
        } else if (event === "done") {
          finished = true;
          patchLast((m) => ({ ...m, id: payload.messageId as string, engine: payload.engine as string, pending: false }));
        } else if (event === "error") {
          throw new Error(payload.message as string);
        }
      };
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        if (!live()) continue; // só termina de receber; a resposta fica salva na conversa antiga
        buffer += decoder.decode(value, { stream: true });
        let index: number;
        while ((index = buffer.indexOf("\n\n")) >= 0) {
          const block = buffer.slice(0, index);
          buffer = buffer.slice(index + 2);
          handle(block);
        }
      }
      if (!live()) return;
      if (!finished) throw new Error("A conexão caiu antes do fim da resposta.");
      router.refresh();
    } catch (err) {
      if (!live()) return;
      const message = err instanceof Error ? err.message : "Não foi possível responder agora.";
      patchLast((m) => ({ ...m, pending: false, content: m.content ? `${m.content}\n\n_${message}_` : `_${message}_` }));
      toast.error(message);
    } finally {
      if (live()) {
        setStreaming(false);
        setActivity(null);
        textareaRef.current?.focus();
      }
    }
  }

  // Pergunta vinda de outra tela (?q=...): envia uma vez ao abrir.
  useEffect(() => {
    if (!initialQuery) return;
    const t = setTimeout(() => {
      if (sentInitial.current) return;
      sentInitial.current = true;
      void send(initialQuery);
    }, 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialQuery]);

  const empty = messages.length === 0;

  return (
    <div className="flex min-h-[calc(100dvh-220px)] flex-col lg:min-h-[calc(100dvh-140px)]">
      <div className="flex-1">
        {empty ? (
          <div className="mx-auto max-w-2xl pt-6 lg:pt-14">
            <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">
                <span className={cn("size-1.5 rounded-full", basic ? "bg-warn" : "bg-ok")} /> {modeLabel}
              </span>
              <h1 className="num mt-5 text-[44px] font-bold uppercase leading-[0.95] tracking-tight text-fg sm:text-[56px]">
                Como posso
                <br />
                <span className="text-accent-bright">ajudar, {firstName}?</span>
              </h1>
              <p className="mt-4 max-w-lg text-[15px] leading-relaxed text-muted">
                Respondo com os seus dados reais: agenda, treinos, receitas, diário alimentar, sono e evolução. Posso montar fichas, ajustar lembretes e lembrar suas
                preferências — sempre com a sua confirmação antes.
              </p>
            </motion.div>
            <ul className="mt-8 grid gap-2.5 sm:grid-cols-2">
              {suggestions.map((s, i) => {
                const Icon = SUGGESTION_ICONS[i] ?? Sparkles;
                return (
                  <motion.li key={s} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.08 + i * 0.05, duration: 0.4 }}>
                    <button
                      type="button"
                      onClick={() => send(s)}
                      disabled={streaming}
                      className="group flex w-full items-center gap-3 rounded-2xl border border-line bg-surface p-4 text-left transition-colors hover:border-accent-line hover:bg-surface-2"
                    >
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-surface-3 text-accent-bright transition-colors group-hover:bg-accent/20">
                        <Icon className="size-4.5" />
                      </span>
                      <span className="text-[14px] font-medium leading-snug text-fg">{s}</span>
                    </button>
                  </motion.li>
                );
              })}
            </ul>
          </div>
        ) : (
          <ol className="mx-auto max-w-2xl space-y-6 pb-4" aria-live="polite">
            <AnimatePresence initial={false}>
              {messages.map((m) =>
                m.role === "user" ? (
                  <motion.li key={m.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="flex justify-end">
                    <p className="max-w-[85%] whitespace-pre-wrap rounded-[22px] rounded-br-md bg-accent px-4 py-2.5 text-[15px] leading-relaxed text-white shadow-[0_10px_30px_-18px_rgb(16_185_170/0.9)]">{m.content}</p>
                  </motion.li>
                ) : (
                  <motion.li key={m.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="flex gap-3">
                    <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-xl border border-accent-line bg-accent-soft text-accent-bright" aria-hidden>
                      <Sparkles className="size-4" />
                    </span>
                    <div className="min-w-0 flex-1 space-y-3">
                      {m.content ? <Markdown text={m.content} /> : m.pending ? <Thinking label={activity} /> : null}
                      {m.pending && m.content && activity && <Thinking label={activity} />}
                      {m.actions.length > 0 && (
                        <div className="space-y-2.5">
                          {m.actions.map((a) => (
                            <ActionCard key={a.id} action={a} onChange={updateAction} />
                          ))}
                        </div>
                      )}
                      {m.engine === "local" && !m.pending && <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-dim">Modo básico</p>}
                    </div>
                  </motion.li>
                ),
              )}
            </AnimatePresence>
          </ol>
        )}
      </div>

      <div className="sticky bottom-[calc(64px+env(safe-area-inset-bottom))] z-20 -mx-4 mt-2 bg-[linear-gradient(to_top,var(--color-bg)_72%,transparent)] px-4 pb-3 pt-7 sm:-mx-6 sm:px-6 lg:bottom-0 lg:mx-0 lg:px-0 lg:pb-6">
        <div className="mx-auto w-full max-w-2xl">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void send(input);
          }}
          className="flex items-end gap-2 rounded-[26px] border border-line-strong bg-surface-2/95 p-2 pl-4 shadow-[0_20px_50px_-20px_rgb(0_0_0/0.9)] backdrop-blur-xl focus-within:border-accent-line"
        >
          <label htmlFor="assistant-input" className="sr-only">
            Mensagem para o assistente
          </label>
          <textarea
            ref={textareaRef}
            id="assistant-input"
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              e.target.style.height = "auto";
              e.target.style.height = `${Math.min(e.target.scrollHeight, 160)}px`;
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void send(input);
              }
            }}
            rows={1}
            maxLength={2000}
            placeholder={streaming ? "Respondendo…" : "Pergunte ou peça algo…"}
            className="max-h-40 min-h-[44px] flex-1 resize-none bg-transparent py-2.5 text-base leading-relaxed text-fg placeholder:text-dim focus:outline-none"
          />
          <VoiceInputButton disabled={streaming} onInterim={setInput} onFinal={(text) => void send(text)} />
          <button
            type="submit"
            disabled={streaming || !input.trim()}
            aria-label="Enviar"
            className="flex size-11 shrink-0 items-center justify-center rounded-full bg-accent text-white transition-[background-color,opacity,transform] hover:bg-accent-deep active:scale-95 disabled:opacity-35"
          >
            {streaming ? <Spinner /> : <ArrowUp className="size-5" strokeWidth={2.4} />}
          </button>
        </form>
        <p className="mt-2 px-2 text-center text-[11px] leading-relaxed text-dim">
          {basic ? (
            <>
              Modo básico: respostas montadas pelo app com os seus dados.{" "}
              <Link href="/ajustes#assistente" className="underline underline-offset-2 hover:text-muted">
                Ver opções
              </Link>
            </>
          ) : (
            "Confira informações importantes. Não substitui educador físico, nutricionista ou médico."
          )}
        </p>
        </div>
      </div>
    </div>
  );
}
