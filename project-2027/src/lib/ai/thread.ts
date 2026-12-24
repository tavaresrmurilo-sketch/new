import type { ChatTurn } from "./types";
import { NEW_THREAD, understand, type Ask, type Thread } from "./understand";

/**
 * O fio da conversa no modo básico: relê as últimas mensagens e guarda o assunto, a última lista
 * mostrada e as propostas que ainda esperam confirmação. Nada do que foi dito antes é executado de
 * novo: o passado só ajuda a entender a mensagem atual.
 */

const RECIPE_LINK = /\[([^\]]+)\]\(\/nutricao\/receitas\/([0-9a-f]{8}-[0-9a-f-]{27})\)/g;
const NUMBERED_EXERCISE = /^\d{1,2}\. \*\*(.+?)\*\* · /gm;
const EXPLAINED_EXERCISE = /^\*\*(.+?)\*\* · /;

function afterReply(thread: Thread, reply: string): Thread {
  let { last, listed, seen } = thread;
  // Exercício que não existe na biblioteca: vale a outra leitura da mensagem.
  if (last?.do === "exercicio") {
    const name = EXPLAINED_EXERCISE.exec(reply)?.[1];
    last = name ? { ...last, name, sure: true, or: undefined } : (last.or ?? last);
  }
  // A evolução de um exercício: vale o nome que o app encontrou, para "e nos últimos 30 dias?".
  if (last?.do === "evolucao-exercicio") {
    const name = EXPLAINED_EXERCISE.exec(reply)?.[1];
    last = name ? { ...last, exercise: name, sure: true, or: undefined } : last;
  }
  const recipes = [...reply.matchAll(RECIPE_LINK)].map((m) => ({ title: m[1], id: m[2] }));
  if (recipes.length) seen = [...new Set([...seen, ...recipes.map((r) => r.id)])];
  if (recipes.length > 1 || (recipes.length === 1 && last?.do !== "ver-receita")) listed = { kind: "receitas", items: recipes };
  const exercises = [...reply.matchAll(NUMBERED_EXERCISE)].map((m) => m[1]);
  if (exercises.length) listed = { kind: "exercicios", items: exercises };
  return { ...thread, last, listed, seen };
}

export function readThread(history: readonly ChatTurn[], today: string): Thread {
  let thread: Thread = NEW_THREAD;
  for (const [i, turn] of history.entries()) {
    if (turn.role === "assistant") {
      // Só na última resposta importa o que ainda está aberto; nas de antes, vale como foi na hora.
      const proposals = (turn.proposals ?? []).filter((p) => i < history.length - 1 || p.status === "pendente").map(({ id, type }) => ({ id, type }));
      thread = { ...afterReply(thread, turn.content), proposals };
      continue;
    }
    const ask = understand(turn.content, today, thread);
    thread = { ...thread, latest: ask.do, said: [...thread.said, turn.content], ...(KEEPS_SUBJECT.has(ask.do) ? {} : { last: ask }) };
  }
  return thread;
}

/** Cumprimentos e respostas curtas não mudam o assunto. */
const KEEPS_SUBJECT = new Set<Ask["do"]>(["social", "nao-sei", "proposta-sim", "proposta-nao", "proposta-mudar", "proposta-duvida", "fora-da-lista"]);

const EARLIER_CHARS = 600;

/**
 * O começo de uma conversa longa, que já não cabe no pedido à IA externa: só o que a pessoa
 * escreveu, em trechos curtos, dos mais recentes para trás até o limite.
 */
export function earlierTopics(turns: readonly ChatTurn[]): string | null {
  const parts: string[] = [];
  let size = 0;
  for (const turn of [...turns].reverse()) {
    if (turn.role !== "user") continue;
    const text = turn.content.replace(/[“”"]/g, "'").replace(/\s+/g, " ").trim();
    // O corte nunca deixa meio telefone ou e-mail para trás: assim eles ainda viram marcadores ou somem.
    const cut = text.length > 90 ? `${text.slice(0, 87).replace(/\s?\S*$/, "").replace(/[\d\s().+/-]+$/, "")}…` : text;
    if (cut === "…") continue;
    size += cut.length + 4;
    if (size > EARLIER_CHARS) break;
    parts.unshift(`“${cut}”`);
  }
  return parts.length ? parts.join("; ") : null;
}
