export type Option = { value: string; label: string };

export const EVENT_CATEGORIES: Option[] = [
  { value: "pessoal", label: "Pessoal" },
  { value: "treino", label: "Treino" },
  { value: "saude", label: "Saúde" },
  { value: "trabalho", label: "Trabalho" },
  { value: "estudos", label: "Estudos" },
  { value: "familia", label: "Família" },
  { value: "outro", label: "Outro" },
];

export const TASK_CATEGORIES: Option[] = [
  { value: "pessoal", label: "Pessoal" },
  { value: "saude", label: "Saúde" },
  { value: "treino", label: "Treino" },
  { value: "alimentacao", label: "Alimentação" },
  { value: "casa", label: "Casa" },
  { value: "trabalho", label: "Trabalho" },
  { value: "estudos", label: "Estudos" },
  { value: "outro", label: "Outro" },
];

/** Categorias de versões anteriores, mantidas só para exibir registros antigos. */
const LEGACY_LABELS: Record<string, string> = {
  escola: "Estudos",
  competicao: "Evento",
  esportiva: "Esporte",
  fisica: "Treino",
  tecnica: "Técnica",
  salto: "Pontuação",
  fisico: "Físico",
};

export const PRIORITIES: Option[] = [
  { value: "1", label: "Alta" },
  { value: "2", label: "Normal" },
  { value: "3", label: "Baixa" },
];

export const TASK_REPEAT: Option[] = [
  { value: "none", label: "Não repete" },
  { value: "daily", label: "Todo dia" },
  { value: "weekly", label: "Toda semana" },
  { value: "monthly", label: "Todo mês" },
];

/** Aviso do compromisso, em minutos antes; -1 = sem aviso. Sem escolha guardada, vale "30 min antes". */
export const REMINDER_OPTIONS: Option[] = [
  { value: "-1", label: "Sem lembrete" },
  { value: "0", label: "Na hora" },
  { value: "10", label: "10 min antes" },
  { value: "30", label: "30 min antes" },
  { value: "60", label: "1 hora antes" },
  { value: "120", label: "2 horas antes" },
  { value: "1440", label: "1 dia antes" },
];

export const WEEKDAY_OPTIONS: Option[] = [
  { value: "1", label: "Seg" },
  { value: "2", label: "Ter" },
  { value: "3", label: "Qua" },
  { value: "4", label: "Qui" },
  { value: "5", label: "Sex" },
  { value: "6", label: "Sáb" },
  { value: "0", label: "Dom" },
];

export function labelOf(options: Option[], value: string | null | undefined): string {
  return options.find((o) => o.value === value)?.label ?? (value ? (LEGACY_LABELS[value] ?? value) : "");
}

/** Cor (token) por categoria de compromisso — poucas cores, só para identificar. */
export function categoryColor(category: string): string {
  switch (category) {
    case "treino":
      return "var(--color-accent)";
    case "competicao":
      return "var(--color-gold)";
    case "escola":
    case "estudos":
    case "trabalho":
      return "var(--color-cyan)";
    case "saude":
      return "var(--color-ok)";
    default:
      return "var(--color-silver)";
  }
}

export const PR_CATEGORIES: Option[] = [
  { value: "forca", label: "Força" },
  { value: "resistencia", label: "Resistência e cardio" },
  { value: "mobilidade", label: "Mobilidade" },
  { value: "outro", label: "Outro" },
];

export const GOAL_CATEGORIES: Option[] = [
  { value: "saude", label: "Saúde" },
  { value: "treino", label: "Treino" },
  { value: "alimentacao", label: "Alimentação" },
  { value: "sono", label: "Sono" },
  { value: "habitos", label: "Hábitos" },
  { value: "pessoal", label: "Pessoal" },
];

export const GOAL_STATUS: Option[] = [
  { value: "ativa", label: "Em andamento" },
  { value: "concluida", label: "Concluída" },
  { value: "pausada", label: "Pausada" },
];
