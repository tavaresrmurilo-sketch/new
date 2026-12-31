/**
 * Gamificação do NEXVITA: níveis, conquistas, missões e desafios, a partir dos registros da
 * pessoa. O nível vem dos pontos (regras em lib/points/engine). Princípios:
 * - Constância acima de volume: contam DIAS (dois treinos no mesmo dia valem como um).
 * - Descanso conta: dia de descanso planejado vale tanto quanto uma sessão de mobilidade.
 * - Nada de peso, restrição alimentar, calorias ou treinar todos os dias: nenhuma conquista,
 *   missão ou desafio premia isso.
 * Módulo puro, testado em tests/unit/gamification.test.ts.
 */

import { APP_NAME } from "@/lib/brand";
import { INVITE_MILESTONES } from "@/lib/referral-rules";
import { addDays, eachDay, startOfWeek } from "@/lib/dates";

export type DayFacts = {
  workout: boolean;
  mobility: boolean;
  rest: boolean;
  water: boolean;
  habits: number;
  habitsTarget: number;
  checkin: boolean;
  sleepLogged: boolean;
  /** Sono registrado dentro da faixa recomendada para a idade. */
  sleepOk: boolean;
  diary: boolean;
};

export const EMPTY_DAY: DayFacts = { workout: false, mobility: false, rest: false, water: false, habits: 0, habitsTarget: 0, checkin: false, sleepLogged: false, sleepOk: false, diary: false };

/** Totais de todo o histórico. */
export type Totals = {
  workoutDays: number;
  mobilityDays: number;
  restDays: number;
  waterDays: number;
  habitChecks: number;
  checkins: number;
  sleepLogs: number;
  diaryDays: number;
  records: number;
  /** Convites que valeram (lib/referrals): só conquistas, sem XP. */
  validReferrals: number;
};

/**
 * Pesos da contagem anterior aos pontos. Só servem para dar o ponto de partida de cada conta (lib/data/points):
 * o que a pessoa já tinha somado continua valendo.
 */
export const XP_WEIGHTS: Record<keyof Totals, number> = {
  workoutDays: 50,
  mobilityDays: 20,
  restDays: 20,
  waterDays: 10,
  habitChecks: 4,
  checkins: 5,
  sleepLogs: 5,
  diaryDays: 5,
  records: 25,
  // Convidar pessoas não dá XP: o nível mede o cuidado consigo, não a divulgação do app.
  validReferrals: 0,
};

export function xpFrom(totals: Totals): number {
  return (Object.keys(XP_WEIGHTS) as Array<keyof Totals>).reduce((sum, k) => sum + Math.max(0, totals[k]) * XP_WEIGHTS[k], 0);
}

/** Pontos para chegar ao nível n (n ≥ 1): 0, 100, 300, 600, 1000, 1500… */
export function levelThreshold(n: number): number {
  return 50 * n * (n - 1);
}

const LEVEL_TITLES: Array<[number, string]> = [
  [12, "Referência"],
  [9, "Inspiração"],
  [6, "Dedicação"],
  [4, "Constância"],
  [2, "Em movimento"],
  [1, "Primeiros passos"],
];

export type Level = { level: number; title: string; points: number; floor: number; next: number; progress: number };

export function levelFor(points: number): Level {
  let level = 1;
  while (levelThreshold(level + 1) <= points) level++;
  const floor = levelThreshold(level);
  const next = levelThreshold(level + 1);
  return { level, title: LEVEL_TITLES.find(([min]) => level >= min)![1], points, floor, next, progress: (points - floor) / (next - floor) };
}

/** Dia ativo: qualquer cuidado registrado — treino, mobilidade, descanso planejado, água, hábito, check-in ou sono. */
export function isActiveDay(d: DayFacts | undefined): boolean {
  return Boolean(d && (d.workout || d.mobility || d.rest || d.water || d.habits > 0 || d.checkin || d.sleepLogged));
}

/** Dias ativos seguidos até hoje (ou até ontem, se hoje ainda não teve registro). */
export function consistencyStreak(days: ReadonlyMap<string, DayFacts>, today: string): number {
  let d = isActiveDay(days.get(today)) ? today : addDays(today, -1);
  let n = 0;
  while (isActiveDay(days.get(d))) {
    n++;
    d = addDays(d, -1);
  }
  return n;
}

function longestRun(dates: string[], test: (d: string) => boolean): number {
  let best = 0;
  let run = 0;
  for (const d of dates) {
    run = test(d) ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return best;
}

/** Intensidade do dia no calendário (0 a 4): movimento ou descanso, água, hábitos e autocuidado (check-in ou sono). */
export function dayIntensity(d: DayFacts | undefined): 0 | 1 | 2 | 3 | 4 {
  if (!d) return 0;
  const n = (d.workout || d.mobility || d.rest ? 1 : 0) + (d.water ? 1 : 0) + (d.habits > 0 ? 1 : 0) + (d.checkin || d.sleepLogged ? 1 : 0);
  return n as 0 | 1 | 2 | 3 | 4;
}

/* -------------------------------- Conquistas -------------------------------- */

export type Achievement = {
  key: string;
  title: string;
  description: string;
  icon: "dumbbell" | "flame" | "droplet" | "moon" | "leaf" | "heart" | "check" | "trophy" | "scale" | "notebook" | "gift";
  current: number;
  target: number;
  unlocked: boolean;
};

/** Semanas (segunda a domingo) com 2+ dias de treino ou mobilidade E pelo menos 1 dia sem treino. */
function balancedWeeks(days: ReadonlyMap<string, DayFacts>, start: string, today: string): boolean[] {
  const out: boolean[] = [];
  for (let ws = startOfWeek(start); ws <= today; ws = addDays(ws, 7)) {
    const week = eachDay(ws, addDays(ws, 6));
    if (addDays(ws, 6) > today) break; // só semanas completas
    const moving = week.filter((d) => days.get(d)?.workout || days.get(d)?.mobility).length;
    const resting = week.filter((d) => !days.get(d)?.workout).length;
    out.push(moving >= 2 && resting >= 1);
  }
  return out;
}

export function achievements(totals: Totals, days: ReadonlyMap<string, DayFacts>, start: string, today: string): Achievement[] {
  const period = eachDay(start, today);
  const waterRun = longestRun(period, (d) => Boolean(days.get(d)?.water));
  const sleepRun = longestRun(period, (d) => Boolean(days.get(d)?.sleepLogged));
  const activeRun = longestRun(period, (d) => isActiveDay(days.get(d)));
  const balanced = balancedWeeks(days, start, today);
  const balancedRun = longestRun(balanced.map((_, i) => String(i)), (i) => balanced[Number(i)]!);
  const a = (key: string, title: string, description: string, icon: Achievement["icon"], current: number, target: number): Achievement => ({
    key,
    title,
    description,
    icon,
    current: Math.min(current, target),
    target,
    unlocked: current >= target,
  });
  return [
    a("primeiro_treino", "Primeiro treino", "Concluiu o primeiro treino no app.", "dumbbell", totals.workoutDays, 1),
    a("dez_treinos", "10 dias de treino", "Treinou em 10 dias diferentes.", "dumbbell", totals.workoutDays, 10),
    a("cinquenta_treinos", "50 dias de treino", "Treinou em 50 dias diferentes — constância de verdade.", "trophy", totals.workoutDays, 50),
    a("equilibrio", "Equilíbrio", "4 semanas seguidas com 2 ou mais dias de movimento e pelo menos 1 dia de descanso.", "scale", balancedRun, 4),
    a("descanso", "Descanso também é treino", "Registrou 5 dias de descanso planejado.", "moon", totals.restDays, 5),
    a("corpo_solto", "Corpo solto", "Fez 10 sessões de alongamento ou mobilidade.", "leaf", totals.mobilityDays, 10),
    a("agua_7", "Hidratação em dia", "7 dias seguidos na meta de água.", "droplet", waterRun, 7),
    a("agua_30", "30 dias na meta de água", "Bateu a meta de água em 30 dias.", "droplet", totals.waterDays, 30),
    a("sono", "Sono em foco", "Registrou o sono 7 noites seguidas.", "moon", sleepRun, 7),
    a("autoconhecimento", "Autoconhecimento", "Fez 14 check-ins de bem-estar.", "heart", totals.checkins, 14),
    a("habitos", "Hábitos que ficam", "Marcou 50 hábitos concluídos.", "check", totals.habitChecks, 50),
    a("recorde", "Recorde pessoal", "Bateu a primeira marca pessoal num treino.", "trophy", totals.records, 1),
    a("diario", "Diário em dia", "Registrou o que comeu em 7 dias.", "notebook", totals.diaryDays, 7),
    a("constancia_30", "30 dias de constância", "Cuidou de si 30 dias seguidos (descanso conta!).", "flame", activeRun, 30),
    ...INVITE_MILESTONES.map((m) => a(m.key, m.title, m.description, "gift", totals.validReferrals, m.target)),
  ];
}

/* --------------------------------- Desafios --------------------------------- */

export type Challenge = { key: string; title: string; description: string; current: number; target: number; done: boolean };

type ChallengeDef = { key: string; title: string; description: string; target: number; count: (d: DayFacts) => boolean };

const CHALLENGES: ChallengeDef[] = [
  { key: "mover_3", title: "Movimente-se 3 dias", description: "Treino, caminhada ou mobilidade em 3 dias da semana.", target: 3, count: (d) => d.workout || d.mobility },
  { key: "agua_4", title: "Água na meta em 4 dias", description: "Bata a meta de hidratação em 4 dias.", target: 4, count: (d) => d.water },
  { key: "alongar_2", title: "2 sessões de alongamento", description: "Duas rotinas de alongamento ou mobilidade.", target: 2, count: (d) => d.mobility },
  { key: "sono_4", title: "Durma bem 4 noites", description: "Registre 4 noites dentro da faixa de sono recomendada.", target: 4, count: (d) => d.sleepOk },
  { key: "checkin_5", title: "Check-in em 5 dias", description: "Perceber como você está ajuda a ajustar o treino.", target: 5, count: (d) => d.checkin },
  { key: "habitos_4", title: "Hábitos em dia 4 vezes", description: "Conclua todos os hábitos do dia em 4 dias.", target: 4, count: (d) => d.habitsTarget > 0 && d.habits >= d.habitsTarget },
  { key: "descanso_1", title: "Planeje um descanso", description: "Registre um dia de descanso: recuperar também é evoluir.", target: 1, count: (d) => d.rest },
  { key: "diario_3", title: "Diário em 3 dias", description: "Registre o que comeu em 3 dias, sem contar calorias.", target: 3, count: (d) => d.diary },
];

/** Número da semana desde uma segunda-feira de referência (para revezar os desafios). */
function weekIndex(weekStart: string): number {
  return Math.round((Date.parse(`${weekStart}T12:00:00Z`) - Date.parse("2024-01-01T12:00:00Z")) / (7 * 86_400_000));
}

/** Três desafios da semana (revezam toda segunda-feira), com o progresso até hoje. */
export function weeklyChallenges(days: ReadonlyMap<string, DayFacts>, today: string): Challenge[] {
  const ws = startOfWeek(today);
  const idx = weekIndex(ws);
  const week = eachDay(ws, today);
  return [0, 1, 2].map((k) => {
    const def = CHALLENGES[(((idx * 3 + k) % CHALLENGES.length) + CHALLENGES.length) % CHALLENGES.length]!;
    const current = week.filter((d) => def.count(days.get(d) ?? EMPTY_DAY)).length;
    return { key: def.key, title: def.title, description: def.description, current: Math.min(current, def.target), target: def.target, done: current >= def.target };
  });
}

/* --------------------------------- Missões ---------------------------------- */

export type Mission = { key: string; title: string; done: boolean; href: string };

/** Três missões de hoje, de acordo com o plano do dia (treino, descanso ou dia livre). */
export function dailyMissions(today: DayFacts, plan: { gymDay: boolean; restDay: boolean }): Mission[] {
  const move: Mission = plan.restDay
    ? { key: "descanso", title: "Descanse de verdade: só mobilidade leve, se quiser", done: today.rest || today.mobility, href: "/recuperacao" }
    : plan.gymDay
      ? { key: "treino", title: "Faça o treino de hoje", done: today.workout, href: "/treino" }
      : { key: "mover", title: "10 minutos de mobilidade ou uma caminhada", done: today.mobility || today.workout, href: "/recuperacao/mobilidade" };
  const water: Mission = { key: "agua", title: "Beba a sua meta de água", done: today.water, href: "/nutricao/agua" };
  const care: Mission =
    today.habitsTarget > 0
      ? { key: "habitos", title: "Marque os hábitos de hoje", done: today.habits >= today.habitsTarget, href: "/hoje#habitos" }
      : { key: "checkin", title: "Faça o check-in de bem-estar", done: today.checkin, href: "/recuperacao" };
  return [move, water, care];
}

/** Texto para compartilhar (só o que a pessoa vê na tela; nada de dados de saúde detalhados). */
export function shareText(level: Level, streak: number, unlocked: number): string {
  const parts = [`Nível ${level.level} (${level.title}) no ${APP_NAME}`];
  if (streak > 1) parts.push(`${streak} dias seguidos cuidando de mim`);
  if (unlocked > 0) parts.push(`${unlocked} ${unlocked === 1 ? "conquista" : "conquistas"}`);
  return `${parts.join(" · ")}.`;
}
