import type { MealSlot, NotificationPrefs, SummaryItem } from "@/lib/db/schema";
import { addDays, minutesToTime, timeToMinutes } from "@/lib/dates";
import { DEFAULT_SUMMARY_ITEMS } from "@/lib/notification-categories";
import { decimalText } from "@/lib/number";
import { plural } from "@/lib/plural";
import { workoutNoun } from "@/lib/profile-options";

/**
 * Cálculo dos lembretes do dia (função pura, testável). Quem executa decide quais já
 * venceram e garante, pelo registro de envios, que cada lembrete sai uma única vez.
 */

export type ReminderItem = {
  kind: "evento" | "tarefa" | "treino" | "refeicao" | "descanso" | "google" | "sono";
  key: string;
  title: string;
  start: string | null;
  allDay: boolean;
  done?: boolean;
  meta?: string | null;
  location?: string | null;
  sourceId?: string;
  slot?: MealSlot;
  /** Antecedência do lembrete (eventos): vazio = padrão; negativo = sem lembrete. */
  leadMinutes?: number | null;
};

/** Sem escolha no compromisso, o aviso sai 30 minutos antes. */
export const DEFAULT_EVENT_LEAD = 30;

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
  /** Ficha do dia: o lembrete abre direto o treino dela. */
  planId?: string | null;
  /** Horário próprio da ficha do dia ("HH:MM"); vazio = horário de academia do perfil. */
  planTime?: string | null;
  items: ReminderItem[];
  /** Compromissos de amanhã com horário: o aviso de alguns sai hoje ("1 dia antes", ou logo depois da meia-noite). */
  tomorrowEvents?: ReminderItem[];
  untimedTaskCount: number;
  hydrationMl: number;
  hydrationGoalMl: number;
  hasCheckin: boolean;
  hasSleepLog: boolean;
  /** Onde treina (academia, casa, ar livre, misto): define o texto do lembrete de treino. */
  trainingPlace?: string;
  /** Faixa de sono recomendada para a idade (padrão de adultos: 7 a 9 h). */
  sleepRange?: { min: number; max: number };
  /** Nomes dos hábitos de hoje ainda não marcados. */
  pendingHabits?: string[];
  /** Já fez uma rotina de alongamento/mobilidade hoje. */
  stretchDone?: boolean;
  /** Dia da semana (0 = domingo), para a revisão semanal. */
  weekday?: number;
  /** O treino de ontem teve esforço 9 ou 10. */
  intenseYesterday?: boolean;
};

export type Reminder = {
  key: string;
  at: number;
  title: string;
  body: string;
  url: string;
  tag: string;
  /** 1 = compromissos, tarefas e treino; 2 = refeições, sono, check-in e resumo; 3 = os demais. */
  priority: 1 | 2 | 3;
  /** Compromissos e tarefas com horário marcados pela pessoa: passam pelo horário silencioso e pelo limite diário. */
  essential: boolean;
};

type ReminderDraft = Omit<Reminder, "priority" | "essential">;

/** Prioridade e se é essencial, pela etiqueta do lembrete. */
function classify(tag: string): Pick<Reminder, "priority" | "essential"> {
  if (tag.startsWith("evento-") || tag.startsWith("tarefa-")) return { priority: 1, essential: true };
  if (tag === "academia") return { priority: 1, essential: false };
  if (tag === "refeicao" || tag === "sono" || tag === "checkin" || tag === "resumo") return { priority: 2, essential: false };
  return { priority: 3, essential: false };
}

/** O horário (minutos do dia) cai no intervalo silencioso? Aceita intervalos que passam da meia-noite. */
export function inQuietHours(at: number, start: string, end: string): boolean {
  const s = timeToMinutes(start);
  const e = timeToMinutes(end);
  if (s === e) return false;
  return s < e ? at >= s && at < e : at >= s || at < e;
}

/**
 * Limite diário: com `cap` > 0 e `sentToday` lembretes já enviados hoje, só sai o que ainda cabe,
 * na ordem de prioridade. Compromissos e tarefas marcados pela pessoa sempre saem.
 */
export function applyDailyCap(due: Reminder[], sentToday: number, cap: number): Reminder[] {
  if (!cap || cap <= 0) return due;
  let room = Math.max(0, cap - sentToday);
  return [...due]
    .sort((a, b) => a.priority - b.priority || a.at - b.at)
    .filter((r) => {
      if (r.essential) return true;
      if (room <= 0) return false;
      room -= 1;
      return true;
    });
}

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

/** Horário do resumo (minutos do dia): o escolhido, nunca antes de acordar; sem escolha, 5 min depois de acordar. */
export function summaryMinutes(prefs: Pick<NotificationPrefs, "summaryTime">, wakeTime: string): number {
  const wake = timeToMinutes(wakeTime);
  return prefs.summaryTime ? Math.max(wake, timeToMinutes(prefs.summaryTime)) : wake + 5;
}

const liters = (ml: number) => decimalText(ml / 1000, 2);

function habitList(names: string[]): string {
  const shown = names.slice(0, 3);
  const rest = names.length - shown.length;
  return rest > 0 ? `${shown.join(", ")} e mais ${rest}` : shown.length > 1 ? `${shown.slice(0, -1).join(", ")} e ${shown[shown.length - 1]}` : shown[0];
}

export function computeReminders(input: ReminderInput): Reminder[] {
  const { prefs, date } = input;
  const noun = workoutNoun(input.trainingPlace ?? "academia");
  const sleepRef = input.sleepRange ?? { min: 7, max: 9 };
  const pendingHabits = input.pendingHabits ?? [];
  const wake = timeToMinutes(input.wakeTime);
  const sleepRaw = timeToMinutes(input.sleepTime);
  // Quem dorme depois da meia-noite: o dia de lembretes vai até 23:59.
  const dayEnd = sleepRaw > wake ? sleepRaw : 24 * 60 - 1;
  const out: Reminder[] = [];
  const push = (r: ReminderDraft) => {
    const kind = classify(r.tag);
    // O que a própria pessoa marcou avisa a qualquer hora; os lembretes do app, só enquanto ela está acordada.
    const inTime = kind.essential ? r.at > -REMINDER_WINDOW.late && r.at < 24 * 60 : r.at >= wake && r.at <= dayEnd;
    if (inTime) out.push({ ...r, ...kind });
  };
  const pushEvent = (item: ReminderItem, tomorrow: boolean) => {
    const lead = item.leadMinutes ?? DEFAULT_EVENT_LEAD;
    if (!item.start || lead < 0) return;
    const day = tomorrow ? addDays(date, 1) : date;
    push({
      key: `evento:${item.sourceId ?? item.key}:${day}`,
      at: timeToMinutes(item.start) + (tomorrow ? 24 * 60 : 0) - lead,
      title: item.title,
      body: `${tomorrow ? "Amanhã, às" : "Começa às"} ${item.start}${item.location ? ` · ${item.location}` : ""}`,
      url: `/agenda?d=${day}`,
      tag: `evento-${item.sourceId ?? item.key}`,
    });
  };

  if (prefs.dailySummary) {
    // Resumo personalizável: a pessoa escolhe o horário e o que entra (padrão: treino, compromissos e tarefas).
    const chosen = new Set<SummaryItem>(prefs.summaryItems ?? DEFAULT_SUMMARY_ITEMS);
    const parts: string[] = [];
    if (chosen.has("treino")) {
      if (input.restDay) parts.push("dia de descanso");
      else if (input.gymDay && !input.sessionDone) parts.push(`${noun.title.toLowerCase()} às ${input.planTime || input.gymTime}${input.planName ? ` (${input.planName})` : ""}`);
    }
    if (chosen.has("agenda")) {
      const commitments = input.items.filter((i) => i.kind === "evento" || i.kind === "google").length;
      if (commitments > 0) parts.push(plural(commitments, "compromisso", "compromissos"));
    }
    if (chosen.has("tarefas")) {
      const tasks = input.items.filter((i) => i.kind === "tarefa").length + input.untimedTaskCount;
      if (tasks > 0) parts.push(plural(tasks, "tarefa", "tarefas"));
    }
    if (chosen.has("refeicoes")) {
      const planned = input.items.filter((i) => i.kind === "refeicao" && i.meta).length;
      if (planned > 0) parts.push(plural(planned, "refeição planejada", "refeições planejadas"));
    }
    if (chosen.has("agua") && input.hydrationGoalMl > 0) parts.push(`meta de água: ${liters(input.hydrationGoalMl)} L`);
    if (chosen.has("habitos") && pendingHabits.length > 0) parts.push(plural(pendingHabits.length, "hábito", "hábitos"));
    if (chosen.has("sono")) parts.push(`dormir às ${input.sleepTime}`);
    const at = summaryMinutes(prefs, input.wakeTime);
    push({
      key: `resumo:${date}`,
      at,
      title: at < 12 * 60 ? "Bom dia! Seu dia" : at < 18 * 60 ? "Boa tarde! Seu dia" : "Boa noite! Seu dia",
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
    const gymAt = input.planTime || input.gymTime;
    push({
      key: `academia:${date}`,
      at: timeToMinutes(gymAt) - lead,
      title: `${noun.title} às ${gymAt}`,
      body: `${input.planName ?? "Treino do dia"}. Coma algo leve antes e deixe a garrafa de água por perto.`,
      // Toque na notificação: abre direto a ficha do dia (ou o treino dela em andamento).
      url: input.planId ? `/treino/abrir/${input.planId}` : "/treino",
      tag: "academia",
    });
  }

  for (const item of input.items) {
    if (item.allDay || !item.start || item.done) continue;
    const start = timeToMinutes(item.start);
    if (item.kind === "evento" && prefs.agenda) {
      pushEvent(item, false);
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

  if (prefs.agenda) for (const item of input.tomorrowEvents ?? []) pushEvent(item, true);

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
        url: "/nutricao/agua",
        tag: "agua",
      });
    }
  }

  // Dia sem treino (e que não é descanso marcado): convite leve para se movimentar.
  if (prefs.movement && !input.gymDay && !input.restDay && !input.sessionDone) {
    push({
      key: `movimento:${date}`,
      at: timeToMinutes(prefs.movementTime),
      title: "Hora de se movimentar",
      body: "Hoje não tem treino marcado: uma caminhada de 20 a 30 minutos ou uma rotina de mobilidade já fazem diferença.",
      url: "/recuperacao/mobilidade",
      tag: "movimento",
    });
  }

  if (prefs.stretch && !input.stretchDone) {
    push({
      key: `alongamento:${date}`,
      at: timeToMinutes(prefs.stretchTime),
      title: "Hora de alongar",
      body: "5 a 10 minutos de alongamento soltam o corpo e ajudam a relaxar. Escolha uma rotina guiada.",
      url: "/recuperacao/mobilidade",
      tag: "alongamento",
    });
  }

  if (prefs.habits && pendingHabits.length > 0) {
    push({
      key: `habitos:${date}`,
      at: timeToMinutes(prefs.habitsTime),
      title: pendingHabits.length === 1 ? "Falta 1 hábito hoje" : `Faltam ${pendingHabits.length} hábitos hoje`,
      body: `${habitList(pendingHabits)}. Ainda dá tempo, marque quando concluir.`,
      url: "/hoje#habitos",
      tag: "habitos",
    });
  }

  if (prefs.recovery !== false && input.intenseYesterday && !input.sessionDone) {
    push({
      key: `recuperacao:${date}`,
      at: wake + 60,
      title: "Recuperação em dia",
      body: "Ontem o treino foi muito intenso. Hoje, capriche no sono, na água e numa mobilidade leve; aumente a carga só quando se sentir bem.",
      url: "/recuperacao",
      tag: "recuperacao",
    });
  }

  if (prefs.weeklyReview !== false && input.weekday === 0) {
    push({
      key: `revisao:${date}`,
      at: 18 * 60,
      title: "Como foi a sua semana?",
      body: "Veja treinos, hábitos, água e sono da semana, comemore o que deu certo e planeje a próxima.",
      url: "/evolucao/relatorio",
      tag: "revisao",
    });
  }

  if (prefs.sleep) {
    const lead = Math.max(0, Math.min(120, prefs.sleepMinutesBefore));
    push({
      key: `sono:${date}`,
      at: sleepRaw > wake ? sleepRaw - lead : dayEnd,
      title: "Hora de desacelerar",
      body: `Para dormir às ${input.sleepTime}: tela de lado e luz baixa. O recomendado para você é de ${sleepRef.min} a ${sleepRef.max} h de sono.`,
      url: "/recuperacao/sono",
      tag: "sono",
    });
  }

  // Horário silencioso: só compromissos e tarefas marcados pela pessoa continuam avisando.
  const quiet = prefs.quietHours ? out.filter((r) => r.essential || !inQuietHours(r.at, prefs.quietStart ?? "22:00", prefs.quietEnd ?? "07:00")) : out;
  return quiet.sort((a, b) => a.at - b.at);
}

/** O que vem só do perfil e da agenda: define os horários possíveis, sem olhar o que a pessoa já fez. */
export type ReminderPlan = Pick<ReminderInput, "date" | "weekday" | "prefs" | "wakeTime" | "sleepTime" | "gymTime" | "hydrationGoalMl" | "tomorrowEvents"> & {
  /** Compromissos e tarefas com horário. */
  timed: ReminderItem[];
  /** Refeições no dia com treino e no dia sem treino: os horários mudam. */
  meals: { gym: ReminderItem[]; rest: ReminderItem[] };
  /** Horários próprios das fichas do dia. */
  planTimes: string[];
};

/**
 * Tudo o que ainda pode virar lembrete no dia: a mesma conta de `computeReminders`, como se nada tivesse sido feito, nos
 * dois casos de treino. O executor usa só os horários e as chaves, para não ler os registros de quem não tem nada a
 * receber agora.
 */
export function possibleReminders(plan: ReminderPlan): Reminder[] {
  const nothingDone = {
    ...plan,
    restDay: false,
    sessionDone: false,
    planName: null,
    untimedTaskCount: 0,
    hydrationMl: 0,
    hasCheckin: false,
    hasSleepLog: false,
    pendingHabits: [""],
    stretchDone: false,
    intenseYesterday: true,
  };
  return [
    ...computeReminders({ ...nothingDone, gymDay: false, items: [...plan.timed, ...plan.meals.rest] }),
    ...[null, ...plan.planTimes].flatMap((planTime) => computeReminders({ ...nothingDone, gymDay: true, planTime, items: plan.meals.gym })),
  ];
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
  return reminders.filter((r) => isDue(r.at, nowMinutes, window));
}

export const isDue = (at: number, nowMinutes: number, window: { early: number; late: number } = REMINDER_WINDOW) => at <= nowMinutes + window.early && at > nowMinutes - window.late;

export function describeAt(r: Reminder): string {
  return minutesToTime(Math.max(0, r.at));
}
