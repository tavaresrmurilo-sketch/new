import type { MealSlot, MealTimes } from "@/lib/db/schema";

export const MEAL_SLOTS: MealSlot[] = [
  "cafe_da_manha",
  "lanche_manha",
  "almoco",
  "lanche_tarde",
  "pre_treino",
  "pos_treino",
  "jantar",
  "ceia",
];

export const SLOT_LABEL: Record<MealSlot, string> = {
  cafe_da_manha: "Café da manhã",
  lanche_manha: "Lanche da manhã",
  almoco: "Almoço",
  lanche_tarde: "Lanche da tarde",
  pre_treino: "Pré-treino",
  pos_treino: "Pós-treino",
  jantar: "Jantar",
  ceia: "Ceia",
};

export const DEFAULT_MEAL_TIMES: MealTimes = {
  cafe_da_manha: { time: "07:15", enabled: true },
  lanche_manha: { time: "10:00", enabled: true },
  almoco: { time: "12:30", enabled: true },
  lanche_tarde: { time: "15:30", enabled: true },
  pre_treino: { time: "15:00", enabled: true },
  pos_treino: { time: "17:45", enabled: true },
  jantar: { time: "19:30", enabled: true },
  ceia: { time: "21:30", enabled: false },
};

export function isMealSlot(value: string): value is MealSlot {
  return (MEAL_SLOTS as string[]).includes(value);
}

export function timeToMinutes(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

export type SlotSchedule = { slot: MealSlot; time: string; minutes: number };

/**
 * Horários de refeição do dia, em ordem. Pré e pós-treino só entram em dias de academia;
 * nesses dias o lanche da tarde dá lugar a eles quando os horários coincidem.
 */
export function daySchedule(mealTimes: MealTimes, isGymDay: boolean): SlotSchedule[] {
  const items: SlotSchedule[] = [];
  for (const slot of MEAL_SLOTS) {
    const cfg = mealTimes[slot] ?? DEFAULT_MEAL_TIMES[slot];
    if (!cfg?.enabled) continue;
    if (!isGymDay && (slot === "pre_treino" || slot === "pos_treino")) continue;
    items.push({ slot, time: cfg.time, minutes: timeToMinutes(cfg.time) });
  }
  if (isGymDay) {
    const pre = items.find((s) => s.slot === "pre_treino");
    const afternoon = items.find((s) => s.slot === "lanche_tarde");
    if (pre && afternoon && Math.abs(pre.minutes - afternoon.minutes) <= 60) {
      items.splice(items.indexOf(afternoon), 1);
    }
  }
  return items.sort((a, b) => a.minutes - b.minutes);
}

/**
 * Próxima refeição: a que está acontecendo agora (até 45 min depois do horário) ou a próxima
 * do dia. Depois da última, retorna null (o chamador decide mostrar o café de amanhã).
 */
export function nextMeal(schedule: SlotSchedule[], nowMinutes: number): SlotSchedule | null {
  for (const item of schedule) {
    if (item.minutes + 45 >= nowMinutes) return item;
  }
  return null;
}

/** Refeição mais adequada para o horário atual (usada no "o que posso comer agora?"). */
export function slotForNow(schedule: SlotSchedule[], nowMinutes: number): MealSlot {
  if (schedule.length === 0) return "lanche_tarde";
  let best = schedule[0];
  let bestDistance = Infinity;
  for (const item of schedule) {
    const distance = Math.abs(item.minutes - nowMinutes);
    if (distance < bestDistance) {
      best = item;
      bestDistance = distance;
    }
  }
  return best.slot;
}
