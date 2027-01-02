import type { AgendaItem } from "@/lib/data/agenda";
import type { MealRow } from "@/lib/data/nutrition";
import { timeToMinutes } from "@/lib/dates";
import type { FoodEntry, Meal, MealSlot, MealTimes } from "@/lib/db/schema";
import { DEFAULT_MEAL_TIMES, isMealSlot, type SlotSchedule } from "@/lib/nutrition/slots";

/**
 * Rotina do dia, do acordar ao dormir (funções puras, testáveis): os itens da agenda na ordem do relógio,
 * com o que já passou, o que é agora e o que vem depois, e quais ficam à vista na tela Hoje.
 */

/** Duração considerada para o que não tem hora de término (refeição, tarefa, acordar). */
export const DEFAULT_SPAN_MIN = 45;
const DAY = 24 * 60;

export type RoutineMoment = "antes" | "agora" | "depois";
export type RoutineItem = AgendaItem & {
  start: string;
  moment: RoutineMoment;
  /** Fica à vista sem abrir o dia inteiro. */
  main: boolean;
};

export type Routine = {
  /** Com hora marcada, em ordem. */
  timed: RoutineItem[];
  /** Do dia inteiro (descanso planejado, compromissos sem hora). */
  allDay: AgendaItem[];
  /** O que aparece aberto: o treino que já podia ter começado, o que está acontecendo ou o que vem em seguida. */
  focus: RoutineItem | null;
};

/** Quantos itens a rotina mostra antes de guardar os que já passaram. */
export const MAIN_LIMIT = 6;

const isBedtime = (item: AgendaItem) => item.key.startsWith("sleep:");

/** O que a pessoa marcou para o dia: treino, compromissos e tarefas com hora. */
const isAppointment = (item: AgendaItem) => item.kind !== "refeicao" && item.kind !== "sono";

/**
 * Itens à vista: o que está marcado para hoje, a próxima refeição ainda sem registro e, quando não falta
 * mais nada, a hora de dormir. O resto (as outras refeições, acordar) está a um toque, no dia inteiro. Em
 * dias muito cheios, os que já passaram saem primeiro.
 */
function mainKeys(timed: Array<Omit<RoutineItem, "main">>): Set<string> {
  const open = (i: (typeof timed)[number]) => !i.done && i.moment !== "antes";
  const nextMeal = timed.find((i) => i.kind === "refeicao" && open(i));
  const main = timed.filter((i) => isAppointment(i) || i === nextMeal);
  if (!main.some(open)) main.push(...timed.filter((i) => isBedtime(i) && open(i)));
  const spare = main.filter((i) => !open(i) && !isPendingWorkout(i));
  const drop = new Set(spare.slice(0, Math.max(0, main.length - MAIN_LIMIT)));
  return new Set(main.filter((i) => !drop.has(i)).map((i) => i.key));
}

/** Treino de hoje que já podia ter começado e ainda não foi feito. */
const isPendingWorkout = (i: Omit<RoutineItem, "main">) => i.kind === "treino" && !i.done && i.moment !== "depois";

export function buildRoutine(items: AgendaItem[], nowMinutes: number, wakeTime: string): Routine {
  const wake = timeToMinutes(wakeTime);
  const placed = items
    .filter((i): i is AgendaItem & { start: string } => !i.allDay && Boolean(i.start))
    .map((item, index) => {
      let start = timeToMinutes(item.start);
      // Quem dorme depois da meia-noite: o "dormir" fecha o dia, em vez de abrir.
      if (isBedtime(item) && start < wake) start += DAY;
      let end = item.end ? timeToMinutes(item.end) : start + DEFAULT_SPAN_MIN;
      if (end < start) end += DAY;
      const moment: RoutineMoment = nowMinutes < start ? "depois" : nowMinutes <= end ? "agora" : "antes";
      return { item: { ...item, moment }, start, index };
    })
    .sort((a, b) => a.start - b.start || a.index - b.index);
  const keys = mainKeys(placed.map((p) => p.item));
  const timed = placed.map((p) => ({ ...p.item, main: keys.has(p.item.key) }));
  const main = timed.filter((i) => i.main && !i.done);
  // No meio de vários ao mesmo tempo (almoço durante o expediente), vale o que começou por último.
  const current = [...main].reverse().find((i) => i.moment === "agora");
  return {
    timed,
    allDay: items.filter((i) => i.allDay || !i.start),
    focus: main.find(isPendingWorkout) ?? current ?? main.find((i) => i.moment === "depois") ?? null,
  };
}

export type MealView<M = MealRow, E = FoodEntry> = {
  slot: MealSlot;
  time: string;
  minutes: number;
  meals: M[];
  /** Alimentos anotados no diário nesse horário. */
  entries: E[];
  /** Registrada: uma refeição feita ou algum alimento no diário. */
  done: boolean;
};

/**
 * Refeições do dia por horário: as da rotina e também as registradas fora dela (uma ceia num dia sem
 * ceia, por exemplo). É a mesma conta no painel do alto, na rotina e no progresso do dia.
 */
export function mealViews<M extends Pick<Meal, "slot" | "status">, E extends Pick<FoodEntry, "slot">>(
  schedule: SlotSchedule[],
  meals: M[],
  entries: E[],
  mealTimes: MealTimes,
): Array<MealView<M, E>> {
  const slots = new Map<MealSlot, string>(schedule.map((s) => [s.slot, s.time]));
  for (const { slot } of [...meals, ...entries]) {
    if (isMealSlot(slot) && !slots.has(slot)) slots.set(slot, mealTimes[slot]?.time ?? DEFAULT_MEAL_TIMES[slot].time);
  }
  return [...slots]
    .map(([slot, time]) => {
      const own = meals.filter((m) => m.slot === slot);
      const eaten = entries.filter((e) => e.slot === slot);
      return { slot, time, minutes: timeToMinutes(time), meals: own, entries: eaten, done: eaten.length > 0 || own.some((m) => m.status === "feita") };
    })
    .sort((a, b) => a.minutes - b.minutes);
}

/** A próxima refeição ainda sem registro (vale até 45 minutos depois do horário). */
export function nextOpenMeal<T extends Pick<MealView, "minutes" | "done">>(views: T[], nowMinutes: number): T | null {
  return views.find((v) => !v.done && v.minutes + DEFAULT_SPAN_MIN >= nowMinutes) ?? null;
}
