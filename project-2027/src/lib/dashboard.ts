import type { UiPrefs } from "@/lib/db/schema";

/**
 * Cartões da tela Hoje. A pessoa escolhe quais aparecem e em que ordem (Ajustes do painel); a
 * escolha fica em profiles.ui_prefs. Cartões novos de versões futuras entram na posição padrão.
 */
export const DASHBOARD_CARDS = [
  { id: "progresso", label: "Progresso do dia", hint: "Água, hábitos, refeições e treino de hoje" },
  { id: "acoes", label: "Ações rápidas", hint: "Água, treino, refeição e check-in em um toque" },
  { id: "marco", label: "Marco pessoal", hint: "Contagem regressiva, quando houver um marco definido" },
  { id: "treino", label: "Próximo treino", hint: "Ficha do dia ou o próximo dia de treino" },
  { id: "refeicao", label: "Próxima refeição", hint: "O que está planejado ou uma sugestão" },
  { id: "agua", label: "Água", hint: "Copo do dia e registro rápido" },
  { id: "habitos", label: "Hábitos", hint: "Pendentes de hoje e a semana" },
  { id: "agenda", label: "Compromissos", hint: "O que ainda falta hoje na agenda" },
  { id: "sono", label: "Sono e disposição", hint: "Última noite, check-in e prontidão" },
  { id: "conquistas", label: "Missões e conquistas", hint: "Missões do dia, nível e conquistas recentes" },
  { id: "semana", label: "Resumo da semana", hint: "Treinos, hábitos, água e sono vs. semana passada" },
  { id: "tarefas", label: "Tarefas", hint: "Atrasadas, de hoje e sem data" },
] as const;

export type DashboardCardId = (typeof DASHBOARD_CARDS)[number]["id"];

export const DASHBOARD_IDS: DashboardCardId[] = DASHBOARD_CARDS.map((c) => c.id);

export function isDashboardCardId(value: unknown): value is DashboardCardId {
  return typeof value === "string" && (DASHBOARD_IDS as string[]).includes(value);
}

/** Ordem e cartões escondidos, a partir das preferências salvas (ignora valores desconhecidos). */
export function dashboardLayout(prefs: UiPrefs | null | undefined): { order: DashboardCardId[]; hidden: Set<DashboardCardId> } {
  const order = [...new Set((prefs?.dashboardOrder ?? []).filter(isDashboardCardId))];
  DASHBOARD_IDS.forEach((id, index) => {
    if (!order.includes(id)) order.splice(Math.min(index, order.length), 0, id);
  });
  const hidden = new Set((prefs?.dashboardHidden ?? []).filter(isDashboardCardId));
  return { order, hidden };
}

/** Cartões visíveis, na ordem escolhida. */
export function visibleDashboardCards(prefs: UiPrefs | null | undefined): DashboardCardId[] {
  const { order, hidden } = dashboardLayout(prefs);
  return order.filter((id) => !hidden.has(id));
}
