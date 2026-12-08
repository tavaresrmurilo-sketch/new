export type Option = { value: string; label: string };

export const EVENT_CATEGORIES: Option[] = [
  { value: "escola", label: "Escola" },
  { value: "pessoal", label: "Pessoal" },
  { value: "treino", label: "Treino" },
  { value: "competicao", label: "Competição" },
  { value: "saude", label: "Saúde" },
  { value: "familia", label: "Família" },
  { value: "outro", label: "Outro" },
];

export const TASK_CATEGORIES: Option[] = [
  { value: "pessoal", label: "Pessoal" },
  { value: "escola", label: "Escola" },
  { value: "treino", label: "Treino" },
  { value: "casa", label: "Casa" },
  { value: "saude", label: "Saúde" },
  { value: "outro", label: "Outro" },
];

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

export const REMINDER_OPTIONS: Option[] = [
  { value: "", label: "Sem lembrete" },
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
  return options.find((o) => o.value === value)?.label ?? value ?? "";
}

/** Cor (token) por categoria de compromisso — poucas cores, só para identificar. */
export function categoryColor(category: string): string {
  switch (category) {
    case "treino":
      return "var(--color-accent)";
    case "competicao":
      return "var(--color-gold)";
    case "escola":
      return "var(--color-cyan)";
    case "saude":
      return "var(--color-ok)";
    default:
      return "var(--color-silver)";
  }
}

export const COMPETITION_LEVELS: Option[] = [
  { value: "regional", label: "Regional" },
  { value: "estadual", label: "Estadual" },
  { value: "nacional", label: "Nacional" },
  { value: "sul_americano", label: "Sul-americano" },
  { value: "pan_americano", label: "Pan-americano" },
  { value: "internacional", label: "Internacional" },
  { value: "mundial", label: "Mundial" },
  { value: "outro", label: "Outro" },
];

export const COMPETITION_STATUS: Option[] = [
  { value: "planejada", label: "Planejada" },
  { value: "confirmada", label: "Inscrição confirmada" },
  { value: "concluida", label: "Concluída" },
  { value: "cancelada", label: "Cancelada" },
];

export const MEDALS: Option[] = [
  { value: "", label: "Sem medalha" },
  { value: "ouro", label: "Ouro" },
  { value: "prata", label: "Prata" },
  { value: "bronze", label: "Bronze" },
];

export const PR_CATEGORIES: Option[] = [
  { value: "salto", label: "Salto (pontos)" },
  { value: "forca", label: "Força" },
  { value: "fisico", label: "Físico" },
  { value: "outro", label: "Outro" },
];

export const GOAL_CATEGORIES: Option[] = [
  { value: "esportiva", label: "Esportiva" },
  { value: "competicao", label: "Competição" },
  { value: "fisica", label: "Física" },
  { value: "tecnica", label: "Técnica" },
  { value: "pessoal", label: "Pessoal" },
  { value: "escola", label: "Escola" },
];

export const GOAL_STATUS: Option[] = [
  { value: "ativa", label: "Em andamento" },
  { value: "concluida", label: "Concluída" },
  { value: "pausada", label: "Pausada" },
];
