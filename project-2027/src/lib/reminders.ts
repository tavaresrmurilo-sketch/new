import type { MealSlot, NotificationPrefs } from "@/lib/db/schema";
import { minutesToTime, timeToMinutes } from "@/lib/dates";

/**
 * Cálculo dos lembretes do dia (função pura, testável). Quem executa decide quais já
 * venceram e garante, pelo registro de envios, que cada lembrete sai uma única vez.
 */

export type ReminderItem = {
  kind: "evento" | "tarefa" | "treino" | "refeicao" | "competicao" | "descanso" | "google" | "sono";
  key: string;
  title: string;
  start: string | null;
  allDay: boolean;
  done?: boolean;
  meta?: string | null;
  location?: string | null;
  sourceId?: string;
  slot?: MealSlot;
  /** Antecedência do lembrete (eventos). */
  leadMinutes?: number | null;
};

export type ReminderInput = {
  date: string;
  prefs: NotificationPrefs;
  wakeTime: string;
  sleepTime: string;
  gymTime: string;
  gymDay: boolean;
  restDay: boolean;
  sessionDone: boolean;
  planName: string | null;
  items: ReminderItem[];
  untimedTaskCount: number;
  hydrationMl: number;
  hydrationGoalMl: number;
  hasCheckin: boolean;
  hasSleepLog: boolean;
};

export type Reminder = { key: string; at: number; title: string; body: string; url: string; tag: string };

const MEAL_TITLE: Record<MealSlot, string> = {
  cafe_da_manha: "Hora do café da manhã",
  lanche_manha: "Hora do lanche da manhã",
  almoco: "Hora do almoço",
  lanche_tarde: "Hora do lanche da tarde",
  pre_treino: "Hora do pré-treino",
  pos_treino: "Hora do pós-treino",
  jantar: "Hora do jantar",
  ceia: "Hora da ceia",
};

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const liters = (ml: number) => (ml / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 });

export function computeReminders(input: ReminderInput): Reminder[] {
  const { prefs, date } = input;
  const wake = timeToMinutes(input.wakeTime);
  const sleepRaw = timeToMinutes(input.sleepTime);
  // Quem dorme depois da meia-noite: o dia de lembretes vai até 23:59.
  const dayEnd = sleepRaw > wake ? sleepRaw : 24 * 60 - 1;
  const out: Reminder[] = [];
  const push = (r: Reminder) => {
    if (r.at >= wake && r.at <= dayEnd) out.push(r);
  };

  if (prefs.dailySummary) {
    const parts: string[] = [];
    if (input.restDay) parts.push("dia de descanso");
    else if (input.gymDay && !input.sessionDone) parts.push(`academia às ${input.gymTime}${input.planName ? ` (${input.planName})` : ""}`);
    const commitments = input.items.filter((i) => i.kind === "evento" || i.kind === "google" || i.kind === "competicao").length;
    const timedTasks = input.items.filter((i) => i.kind === "tarefa").length;
    const tasks = timedTasks + input.untimedTaskCount;
    if (commitments > 0) parts.push(plural(commitments, "compromisso", "compromissos"));
    if (tasks > 0) parts.push(plural(tasks, "tarefa", "tarefas"));
    push({
      key: `resumo:${date}`,
      at: wake + 5,
      title: "Bom dia! Seu dia",
      body: parts.length ? `Hoje: ${parts.join(", ")}.` : "Nada marcado para hoje. Bom dia para recuperar e organizar a semana.",
      url: "/hoje",
      tag: "resumo",
    });
  }

  if (prefs.checkin && !input.hasCheckin) {
    push({
      key: `checkin:${date}`,
      at: wake + 30,
      title: "Como você acordou?",
      body: input.hasSleepLog ? "Faça o check-in (20 segundos) para ajustar o treino de hoje." : "Registre o sono e faça o check-in para ajustar o treino de hoje.",
      url: "/recuperacao",
      tag: "checkin",
    });
  }

  if (prefs.gym && input.gymDay && !input.restDay && !input.sessionDone) {
    const lead = Math.max(0, Math.min(240, prefs.gymMinutesBefore));
    push({
      key: `academia:${date}`,
      at: timeToMinutes(input.gymTime) - lead,
      title: `Academia às ${input.gymTime}`,
      body: `${input.planName ?? "Treino do dia"}. Faça o pré-treino e leve sua garrafa de água.`,
      url: "/treino",
      tag: "academia",
    });
  }

  for (const item of input.items) {
    if (item.allDay || !item.start || item.done) continue;
    const start = timeToMinutes(item.start);
    if (item.kind === "evento" && prefs.agenda) {
      const lead = item.leadMinutes ?? 30;
      push({
        key: `evento:${item.sourceId ?? item.key}:${date}`,
        at: start - lead,
        title: item.title,
        body: `Começa às ${item.start}${item.location ? ` · ${item.location}` : ""}`,
        url: `/agenda?d=${date}`,
        tag: `evento-${item.sourceId ?? item.key}`,
      });
    } else if (item.kind === "tarefa" && prefs.tasks) {
      push({
        key: `tarefa:${item.sourceId ?? item.key}:${date}`,
        at: start,
        title: `Tarefa: ${item.title}`,
        body: `Marcada para ${item.start}. Toque para concluir.`,
        url: "/agenda/tarefas",
        tag: `tarefa-${item.sourceId ?? item.key}`,
      });
    } else if (item.kind === "refeicao" && prefs.meals && item.slot) {
      push({
        key: `refeicao:${item.slot}:${date}`,
        at: start,
        title: MEAL_TITLE[item.slot],
        body: item.meta ? `Planejado: ${item.meta}.` : "Toque para ver sugestões com o que você tem em casa.",
        url: "/nutricao",
        tag: "refeicao",
      });
    }
  }

  if (prefs.hydration && input.hydrationGoalMl > 0) {
    const interval = Math.max(60, Math.min(240, prefs.hydrationIntervalMin));
    const first = wake + 90;
    const last = dayEnd - 90;
    const span = Math.max(1, last - wake);
    for (let at = first, k = 0; at <= last; at += interval, k++) {
      // Só lembra se estiver abaixo do esperado para o horário (meta distribuída ao longo do dia).
      const expected = input.hydrationGoalMl * Math.min(1, (at - wake) / span);
      if (input.hydrationMl >= expected * 0.85 || input.hydrationMl >= input.hydrationGoalMl) continue;
      push({
        key: `agua:${date}:${k}`,
        at,
        title: "Hora de beber água",
        body: `Você registrou ${liters(input.hydrationMl)} de ${liters(input.hydrationGoalMl)} L hoje.`,
        url: "/recuperacao",
        tag: "agua",
      });
    }
  }

  if (prefs.sleep) {
    const lead = Math.max(0, Math.min(120, prefs.sleepMinutesBefore));
    push({
      key: `sono:${date}`,
      at: sleepRaw > wake ? sleepRaw - lead : dayEnd,
      title: "Hora de desacelerar",
      body: `Para dormir às ${input.sleepTime}: tela de lado e luz baixa. Adolescentes precisam de 8 a 10 h de sono.`,
      url: "/recuperacao/sono",
      tag: "sono",
    });
  }

  return out.sort((a, b) => a.at - b.at);
}

/**
 * Janela de envio. O agendador roda a cada 15 minutos (o plano gratuito da Neon não comporta
 * execuções mais frequentes 24 h por dia): cada lembrete sai na execução mais próxima do
 * horário, até `early` minutos antes ou até `late` minutos depois — tolerância para atrasos ou
 * para uma execução perdida. O registro de envios garante que cada um sai uma única vez, e os
 * textos usam horários absolutos ("Começa às 16:00"), corretos mesmo saindo alguns minutos antes.
 */
export const REMINDER_WINDOW = { early: 8, late: 20 } as const;

/** Lembretes a enviar agora (ver REMINDER_WINDOW). */
export function selectDue(reminders: Reminder[], nowMinutes: number, window: { early: number; late: number } = REMINDER_WINDOW): Reminder[] {
  return reminders.filter((r) => r.at <= nowMinutes + window.early && r.at > nowMinutes - window.late);
}

export function describeAt(r: Reminder): string {
  return minutesToTime(Math.max(0, r.at));
}
