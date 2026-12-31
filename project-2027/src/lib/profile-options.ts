/**
 * Opções de personalização do perfil (objetivos, nível, local de treino e atividades) e regras
 * por faixa etária. Módulo puro: usado no servidor, no onboarding e nos testes.
 */
import { APP_NAME } from "@/lib/brand";
import { diffDays, isValidDate } from "@/lib/dates";

export type Option<T extends string = string> = { value: T; label: string; description?: string };

/* ------------------------------- Faixa etária ------------------------------- */

/** Idade mínima para criar conta. De 13 a 17 anos, com ciência do responsável legal. */
export const MIN_AGE = 13;
export const ADULT_AGE = 18;
export const SENIOR_AGE = 65;

export type AgeGroup = "adolescente" | "adulto" | "idoso";

export const AGE_GROUP_LABEL: Record<AgeGroup, string> = {
  adolescente: "Adolescente (13 a 17 anos)",
  adulto: "Adulto",
  idoso: "65 anos ou mais",
};

/** Idade completa em `today` (datas ISO). null quando a data de nascimento é inválida ou futura. */
export function ageOn(birthDate: string | null | undefined, today: string): number | null {
  if (!birthDate || !isValidDate(birthDate) || !isValidDate(today) || birthDate > today) return null;
  const [by, bm, bd] = birthDate.split("-").map(Number);
  const [ty, tm, td] = today.split("-").map(Number);
  let age = ty - by;
  if (tm < bm || (tm === bm && td < bd)) age -= 1;
  return age;
}

export function ageGroupOf(age: number | null): AgeGroup | null {
  if (age === null) return null;
  if (age < ADULT_AGE) return "adolescente";
  if (age >= SENIOR_AGE) return "idoso";
  return "adulto";
}

/** Menor de idade (ou idade desconhecida): aplica as regras mais protetoras. */
export function isMinorOrUnknown(age: number | null): boolean {
  return age === null || age < ADULT_AGE;
}

/** Validação da data de nascimento no cadastro. */
export function birthDateProblem(birthDate: string, today: string): string | null {
  if (!isValidDate(birthDate)) return "Informe uma data de nascimento válida.";
  if (birthDate > today) return "A data de nascimento não pode estar no futuro.";
  if (diffDays(birthDate, today) > 120 * 366) return "Confira o ano de nascimento.";
  const age = ageOn(birthDate, today);
  if (age === null) return "Informe uma data de nascimento válida.";
  if (age < MIN_AGE) return `O ${APP_NAME} é para pessoas a partir de ${MIN_AGE} anos.`;
  return null;
}

/** Referência de sono por faixa etária (horas por noite). */
export function sleepRange(group: AgeGroup | null): { min: number; max: number; text: string } {
  if (group === "adolescente") return { min: 8, max: 10, text: "8 a 10 horas por noite (adolescentes)" };
  if (group === "idoso") return { min: 7, max: 8, text: "7 a 8 horas por noite (65 anos ou mais)" };
  return { min: 7, max: 9, text: "7 a 9 horas por noite (adultos)" };
}

/* -------------------------------- Objetivos -------------------------------- */

export type Goal =
  | "saude_geral"
  | "condicionamento"
  | "ganhar_massa"
  | "perder_peso"
  | "alimentacao"
  | "energia"
  | "sono"
  | "estresse"
  | "mobilidade"
  | "desempenho";

type GoalOption = Option<Goal> & { adultOnly?: boolean };

export const GOALS: GoalOption[] = [
  { value: "saude_geral", label: "Saúde e bem-estar" },
  { value: "condicionamento", label: "Condicionamento físico" },
  { value: "ganhar_massa", label: "Força e massa muscular" },
  { value: "perder_peso", label: "Perder peso com saúde", adultOnly: true },
  { value: "alimentacao", label: "Comer melhor" },
  { value: "energia", label: "Mais energia no dia a dia" },
  { value: "sono", label: "Dormir melhor" },
  { value: "estresse", label: "Menos estresse" },
  { value: "mobilidade", label: "Flexibilidade e mobilidade" },
  { value: "desempenho", label: "Desempenho no esporte" },
];

export const GOAL_LABEL: Record<string, string> = Object.fromEntries(GOALS.map((g) => [g.value, g.label]));
export const MAX_GOALS = 3;

/** Objetivos oferecidos para a idade: menores não veem metas de perda de peso. */
export function goalsForAge(age: number | null): GoalOption[] {
  return isMinorOrUnknown(age) ? GOALS.filter((g) => !g.adultOnly) : GOALS;
}

/** Mantém só objetivos válidos e adequados à idade (no máximo MAX_GOALS). */
export function sanitizeGoals(goals: string[], age: number | null): Goal[] {
  const allowed = new Set(goalsForAge(age).map((g) => g.value));
  return [...new Set(goals)].filter((g): g is Goal => allowed.has(g as Goal)).slice(0, MAX_GOALS);
}

/* ------------------------------ Nível e local ------------------------------ */

export type ExperienceLevel = "iniciante" | "intermediario" | "avancado";

export const LEVELS: Option<ExperienceLevel>[] = [
  { value: "iniciante", label: "Iniciante", description: "Estou começando ou voltando agora" },
  { value: "intermediario", label: "Intermediário", description: "Treino com regularidade há alguns meses" },
  { value: "avancado", label: "Avançado", description: "Treino há mais de um ano, com constância" },
];

export const LEVEL_LABEL: Record<string, string> = Object.fromEntries(LEVELS.map((l) => [l.value, l.label]));

export function isLevel(value: string): value is ExperienceLevel {
  return LEVELS.some((l) => l.value === value);
}

export type TrainingPlace = "academia" | "casa" | "ar_livre" | "misto";

export const PLACES: Option<TrainingPlace>[] = [
  { value: "academia", label: "Academia" },
  { value: "casa", label: "Em casa" },
  { value: "ar_livre", label: "Ao ar livre" },
  { value: "misto", label: "Academia e casa" },
];

export const PLACE_LABEL: Record<string, string> = Object.fromEntries(PLACES.map((p) => [p.value, p.label]));

export function isPlace(value: string): value is TrainingPlace {
  return PLACES.some((p) => p.value === value);
}

/** Como chamar o treino do dia nos textos e lembretes, conforme o local. */
/** Local de treino em frase: "treina na academia", "treina em casa"… */
export function placePhrase(place: string): string {
  switch (place) {
    case "casa":
      return "em casa";
    case "ar_livre":
      return "ao ar livre";
    case "misto":
      return "na academia e em casa";
    default:
      return "na academia";
  }
}

export function workoutNoun(place: string): { title: string; reminder: string } {
  switch (place) {
    case "casa":
      return { title: "Treino em casa", reminder: "Hora do treino em casa" };
    case "ar_livre":
      return { title: "Treino ao ar livre", reminder: "Hora do treino ao ar livre" };
    case "misto":
      return { title: "Treino", reminder: "Hora do treino" };
    default:
      return { title: "Academia", reminder: "Hora da academia" };
  }
}

/* -------------------------------- Atividades ------------------------------- */

export const ACTIVITIES: Option[] = [
  { value: "musculacao", label: "Musculação" },
  { value: "treino_casa", label: "Treino em casa" },
  { value: "caminhada", label: "Caminhada" },
  { value: "corrida", label: "Corrida" },
  { value: "bicicleta", label: "Bicicleta" },
  { value: "natacao", label: "Natação" },
  { value: "funcional", label: "Funcional" },
  { value: "danca", label: "Dança" },
  { value: "lutas", label: "Lutas" },
  { value: "yoga_pilates", label: "Yoga ou pilates" },
  { value: "esportes", label: "Esportes coletivos" },
  { value: "alongamento", label: "Alongamento" },
];

export const ACTIVITY_LABEL: Record<string, string> = Object.fromEntries(ACTIVITIES.map((a) => [a.value, a.label]));

/* ------------------------------ Hábitos iniciais ---------------------------- */

export type StarterHabit = { name: string; icon: string; color: string };

const BASE_HABITS: StarterHabit[] = [
  { name: "Beber água ao longo do dia", icon: "droplets", color: "cyan" },
  { name: "Dormir no horário", icon: "moon", color: "violet" },
];

const GOAL_HABITS: Partial<Record<Goal, StarterHabit>> = {
  saude_geral: { name: "Movimentar o corpo por 30 minutos", icon: "footprints", color: "blue" },
  condicionamento: { name: "Caminhar ou pedalar 20 minutos", icon: "footprints", color: "blue" },
  ganhar_massa: { name: "Proteína nas principais refeições", icon: "utensils", color: "amber" },
  perder_peso: { name: "Frutas e verduras todos os dias", icon: "apple", color: "green" },
  alimentacao: { name: "Frutas e verduras todos os dias", icon: "apple", color: "green" },
  energia: { name: "Café da manhã completo", icon: "coffee", color: "amber" },
  sono: { name: "Sem telas 30 minutos antes de dormir", icon: "moon-star", color: "violet" },
  estresse: { name: "Respirar com calma por 5 minutos", icon: "wind", color: "cyan" },
  mobilidade: { name: "Alongar 10 minutos", icon: "activity", color: "blue" },
  desempenho: { name: "Aquecer e alongar antes de treinar", icon: "activity", color: "blue" },
};

/** Até 5 hábitos iniciais: dois de base e um por objetivo (sem repetir). */
export function starterHabits(goals: string[]): StarterHabit[] {
  const out = [...BASE_HABITS];
  for (const goal of goals) {
    const habit = GOAL_HABITS[goal as Goal];
    if (habit && !out.some((h) => h.name === habit.name)) out.push(habit);
  }
  if (out.length === BASE_HABITS.length) out.push(GOAL_HABITS.mobilidade!);
  return out.slice(0, 5);
}

/** Meta inicial de água (ml): referência simples e ajustável, sem cálculo por peso corporal. */
export function defaultHydrationGoal(group: AgeGroup | null): number {
  return group === "adolescente" ? 2000 : 2500;
}
