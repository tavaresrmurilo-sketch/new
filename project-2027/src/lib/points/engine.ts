/**
 * Pontos do PROJECT 2027: medem organização e constância. Funções puras, usadas só no servidor
 * (lib/data/points) e nos testes; o aparelho nunca envia pontos, só recebe o resultado.
 *
 * Princípios:
 * - O dia tem teto. Depois dele não há nada a ganhar com mais água, mais treino ou mais registros.
 * - Descansar vale o mesmo que treinar. Um segundo treino no dia não soma, e depois de seis dias
 *   seguidos de treino só o descanso pontua.
 * - Refeição pontua por ter sido registrada. O que foi comido, a quantidade e as calorias não contam,
 *   e pular refeição não soma nada.
 * - Sono e check-in pontuam pelo registro, seja qual for a resposta: não há motivo para inventar.
 * - Carga, repetições, volume, peso e recordes nunca entram na conta.
 * - A semana conta os cinco melhores dias: dois dias de folga não tiram ninguém do lugar.
 */

export type PointKey = "rotina" | "agua" | "refeicoes" | "habitos" | "autocuidado" | "planejamento";

export type PointRule = { key: PointKey; label: string; max: number; how: string };

export const POINT_RULES: readonly PointRule[] = [
  { key: "rotina", label: "Treino ou descanso", max: 25, how: "Concluir o treino do dia ou respeitar o descanso: os dois valem o mesmo." },
  { key: "agua", label: "Água", max: 15, how: "5 pontos a cada terço da sua meta. Passar da meta não soma." },
  { key: "refeicoes", label: "Refeições", max: 15, how: "5 pontos por refeição registrada, até três. O que você comeu e as calorias não contam." },
  { key: "habitos", label: "Hábitos e tarefas", max: 20, how: "5 pontos por hábito ou tarefa concluída no dia, até quatro." },
  { key: "autocuidado", label: "Sono e check-in", max: 15, how: "10 pontos por registrar o sono e 5 pelo check-in, seja qual for a resposta." },
  { key: "planejamento", label: "Dia planejado", max: 10, how: "Ter algo marcado desde a véspera: uma refeição, um compromisso ou uma tarefa." },
];

/** Teto do dia (100): a soma das regras acima. */
export const DAY_MAX = POINT_RULES.reduce((sum, r) => sum + r.max, 0);

/** Depois deste número de dias seguidos com treino, o próximo só pontua com descanso. */
export const MAX_TRAINING_RUN = 6;

/** Um registro vale para o dia dele se for feito no próprio dia ou até o dia seguinte. */
export const LATE_DAYS = 1;

const EACH = 5;
const MAX_MEALS = 3;
const MAX_ITEMS = 4;
const SLEEP = 10;
const CHECKIN = 5;

/** O que aconteceu num dia, lido dos registros da pessoa. */
export type DayRecord = {
  /** Houve treino concluído (quantos, não importa). */
  workout: boolean;
  /** Dias seguidos com treino imediatamente antes deste. */
  workoutRun: number;
  /** Descanso marcado ou sessão de mobilidade. */
  rest: boolean;
  /** Dia da semana com treino na rotina da pessoa. */
  trainingDay: boolean;
  waterMl: number;
  waterGoalMl: number;
  /** Refeições diferentes registradas (café, almoço...). */
  meals: number;
  habitsDone: number;
  tasksDone: number;
  sleepLogged: boolean;
  checkin: boolean;
  /** Havia algo marcado para o dia desde a véspera. */
  plannedAhead: boolean;
};

export const EMPTY_RECORD: DayRecord = {
  workout: false,
  workoutRun: 0,
  rest: false,
  trainingDay: false,
  waterMl: 0,
  waterGoalMl: 0,
  meals: 0,
  habitsDone: 0,
  tasksDone: 0,
  sleepLogged: false,
  checkin: false,
  plannedAhead: false,
};

export type PointPart = { key: PointKey; label: string; points: number; max: number; how: string };
export type DayScore = { points: number; parts: PointPart[] };

const count = (n: number, max: number) => Math.max(0, Math.min(max, Math.floor(Number.isFinite(n) ? n : 0)));

/** A pessoa cuidou de algo neste dia (sem contar o treino, que tem regra própria). */
function hasRecord(d: DayRecord): boolean {
  return d.waterMl > 0 || d.meals > 0 || d.habitsDone > 0 || d.tasksDone > 0 || d.sleepLogged || d.checkin || d.rest;
}

function routinePoints(d: DayRecord): number {
  const full = 25;
  const needsRest = d.workoutRun >= MAX_TRAINING_RUN;
  if (d.workout) return needsRest ? 0 : full;
  if (d.rest) return full;
  // Dia sem treino na rotina: descansar é cumprir o plano, desde que o dia não esteja em branco.
  return (!d.trainingDay || needsRest) && hasRecord(d) ? full : 0;
}

function waterPoints(d: DayRecord): number {
  if (d.waterGoalMl <= 0) return 0;
  return count((Math.max(0, d.waterMl) * 3) / d.waterGoalMl, 3) * EACH;
}

/** Pontos de um dia, com quanto veio de cada parte. */
export function scoreDay(d: DayRecord): DayScore {
  const earned: Record<PointKey, number> = {
    rotina: routinePoints(d),
    agua: waterPoints(d),
    refeicoes: count(d.meals, MAX_MEALS) * EACH,
    habitos: count(d.habitsDone + d.tasksDone, MAX_ITEMS) * EACH,
    autocuidado: (d.sleepLogged ? SLEEP : 0) + (d.checkin ? CHECKIN : 0),
    planejamento: d.plannedAhead && (hasRecord(d) || d.workout) ? 10 : 0,
  };
  const parts = POINT_RULES.map((r) => ({ key: r.key, label: r.label, max: r.max, how: r.how, points: Math.min(r.max, earned[r.key]) }));
  return { parts, points: parts.reduce((sum, p) => sum + p.points, 0) };
}

/* ----------------------------- Semana, mês e ranking ----------------------------- */

export type RankingPeriod = "semana" | "anterior" | "mes";

/** Quantos dias contam em cada período: folgar faz parte e não derruba ninguém. */
export const COUNTED_DAYS: Record<RankingPeriod, number> = { semana: 5, anterior: 5, mes: 20 };

/** Soma dos melhores dias do período. */
export function bestDays(points: number[], counted: number): number {
  return [...points]
    .sort((a, b) => b - a)
    .slice(0, counted)
    .reduce((sum, n) => sum + n, 0);
}

export function isRankingPeriod(value: unknown): value is RankingPeriod {
  return value === "semana" || value === "anterior" || value === "mes";
}

/** Só os primeiros lugares aparecem para as outras pessoas; quem está abaixo vê só a própria posição. */
export const RANKING_TOP = 10;
/** Com menos gente do que isto daria para descobrir quem é quem por eliminação. */
export const RANKING_MIN_PEOPLE = 3;

/** Posição com empates: 1, 2, 2, 4. `totals` em qualquer ordem. */
export function positionOf(total: number, totals: number[]): number {
  return totals.filter((t) => t > total).length + 1;
}
