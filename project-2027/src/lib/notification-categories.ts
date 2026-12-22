/**
 * Categorias da central de notificações (módulo puro, usado no servidor e nas telas). Cada aviso
 * do app pertence a uma categoria, deduzida da etiqueta do lembrete, e cada categoria tem o seu
 * grupo em Ajustes › Notificações.
 */

import type { SummaryItem } from "@/lib/db/schema";
import { internalPath } from "@/lib/internal-path";

export const NOTIFICATION_CATEGORIES = {
  treino: { label: "Treino e movimento", short: "Treino" },
  alimentacao: { label: "Alimentação", short: "Alimentação" },
  hidratacao: { label: "Hidratação", short: "Água" },
  sono: { label: "Sono e recuperação", short: "Sono" },
  habitos: { label: "Hábitos", short: "Hábitos" },
  agenda: { label: "Agenda", short: "Agenda" },
  resumos: { label: "Resumos", short: "Resumos" },
  suporte: { label: "Suporte", short: "Suporte" },
  convites: { label: "Convites", short: "Convites" },
  comunicados: { label: "Comunicados", short: "Comunicados" },
  sistema: { label: "Sistema", short: "Sistema" },
} as const;

export type NotificationCategory = keyof typeof NOTIFICATION_CATEGORIES;

export const CATEGORY_KEYS = Object.keys(NOTIFICATION_CATEGORIES) as NotificationCategory[];

export function isNotificationCategory(value: unknown): value is NotificationCategory {
  return typeof value === "string" && Object.hasOwn(NOTIFICATION_CATEGORIES, value);
}

/** Categoria pela etiqueta do aviso (a mesma usada no aparelho para substituir avisos repetidos). */
export function categoryOfTag(tag: string | null | undefined): NotificationCategory {
  if (!tag) return "sistema";
  if (tag.startsWith("evento-") || tag.startsWith("tarefa-")) return "agenda";
  switch (tag) {
    case "academia":
    case "movimento":
    case "alongamento":
      return "treino";
    case "refeicao":
      return "alimentacao";
    case "agua":
      return "hidratacao";
    case "sono":
    case "checkin":
    case "recuperacao":
      return "sono";
    case "habitos":
      return "habitos";
    case "resumo":
    case "revisao":
      return "resumos";
    case "convite":
      return "convites";
    case "suporte":
      return "suporte";
    case "comunicado":
      return "comunicados";
    default:
      return "sistema";
  }
}

/** Link seguro: só caminhos do próprio app (nada de endereços externos ou "//outro-site"). */
export function safeAppPath(url: string | null | undefined, fallback = "/hoje"): string {
  return internalPath(url) ?? fallback;
}

/** Caminho que marca a notificação como lida e abre a tela dela. */
export function openPath(id: string): string {
  return `/notificacoes/abrir/${id}`;
}

const OPEN_RE = /^\/notificacoes\/abrir\/([0-9a-f-]{36})$/i;

/** Id da notificação num link de abertura (ex.: ao adiar pelo botão do aviso). */
export function notificationIdFromPath(url: string): string | null {
  return OPEN_RE.exec(url)?.[1] ?? null;
}

/** O que pode entrar no resumo do dia, na ordem em que aparece no texto. */
export const SUMMARY_ITEMS: ReadonlyArray<{ key: SummaryItem; label: string }> = [
  { key: "treino", label: "Treino ou descanso" },
  { key: "agenda", label: "Compromissos" },
  { key: "tarefas", label: "Tarefas" },
  { key: "refeicoes", label: "Refeições planejadas" },
  { key: "agua", label: "Meta de água" },
  { key: "habitos", label: "Hábitos do dia" },
  { key: "sono", label: "Hora de dormir" },
];

export const DEFAULT_SUMMARY_ITEMS: SummaryItem[] = ["treino", "agenda", "tarefas"];

export function isSummaryItem(value: unknown): value is SummaryItem {
  return SUMMARY_ITEMS.some((i) => i.key === value);
}
