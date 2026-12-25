import type { UiPrefs } from "@/lib/db/schema";

/**
 * Partes da tela Hoje. No alto ficam água e alimentação; no meio, a rotina do dia em ordem de horário, o que
 * não tem hora e as ações rápidas; embaixo, os cartões de acompanhamento, na ordem que a pessoa quiser. Cada
 * parte pode ser escondida, e a escolha fica em profiles.ui_prefs. Partes novas entram na posição padrão.
 */
export type DashboardZone = "topo" | "rotina" | "abaixo";

export const DASHBOARD_CARDS = [
  { id: "agua", zone: "topo", label: "Água", hint: "Meta do dia e registro em um toque" },
  { id: "refeicao", zone: "topo", label: "Alimentação", hint: "Registro alimentar no alto e a próxima refeição na rotina" },
  { id: "treino", zone: "rotina", label: "Treino", hint: "Ficha do dia ou o próximo dia de treino" },
  { id: "sono", zone: "rotina", label: "Sono e disposição", hint: "Última noite, prontidão, acordar e dormir" },
  { id: "agenda", zone: "rotina", label: "Compromissos", hint: "O que está na sua agenda de hoje" },
  { id: "tarefas", zone: "rotina", label: "Tarefas", hint: "Com hora marcada, atrasadas e sem data" },
  { id: "habitos", zone: "rotina", label: "Hábitos", hint: "Os hábitos de hoje, para marcar" },
  { id: "acoes", zone: "rotina", label: "Ações rápidas", hint: "Treino, check-in, refeição, tarefa, compromisso e assistente" },
  { id: "progresso", zone: "abaixo", label: "Progresso do dia", hint: "Água, hábitos, refeições e treino de hoje" },
  { id: "marco", zone: "abaixo", label: "Marco pessoal", hint: "Contagem regressiva, quando houver um marco definido" },
  { id: "conquistas", zone: "abaixo", label: "Missões e conquistas", hint: "Missões do dia, nível e conquistas recentes" },
  { id: "semana", zone: "abaixo", label: "Resumo da semana", hint: "Treinos, hábitos, água e sono vs. semana passada" },
] as const satisfies ReadonlyArray<{ id: string; zone: DashboardZone; label: string; hint: string }>;

export type DashboardCardId = (typeof DASHBOARD_CARDS)[number]["id"];

export const DASHBOARD_IDS: DashboardCardId[] = DASHBOARD_CARDS.map((c) => c.id);

/** Só os cartões de baixo mudam de lugar: o alto é fixo e a rotina segue o relógio. */
const isMovable = (id: DashboardCardId) => DASHBOARD_CARDS.find((c) => c.id === id)!.zone === "abaixo";

export function isDashboardCardId(value: unknown): value is DashboardCardId {
  return typeof value === "string" && (DASHBOARD_IDS as string[]).includes(value);
}

/** Ordem e partes escondidas, a partir das preferências salvas (ignora valores desconhecidos). */
export function dashboardLayout(prefs: UiPrefs | null | undefined): { order: DashboardCardId[]; hidden: Set<DashboardCardId> } {
  const saved = [...new Set((prefs?.dashboardOrder ?? []).filter(isDashboardCardId))].filter(isMovable);
  DASHBOARD_IDS.filter(isMovable).forEach((id, index) => {
    if (!saved.includes(id)) saved.splice(Math.min(index, saved.length), 0, id);
  });
  const hidden = new Set((prefs?.dashboardHidden ?? []).filter(isDashboardCardId));
  return { order: [...DASHBOARD_IDS.filter((id) => !isMovable(id)), ...saved], hidden };
}

/** Partes visíveis, na ordem em que aparecem. */
export function visibleDashboardCards(prefs: UiPrefs | null | undefined): DashboardCardId[] {
  const { order, hidden } = dashboardLayout(prefs);
  return order.filter((id) => !hidden.has(id));
}
