import "server-only";
import type { AppContext } from "@/lib/context";
import type { DashboardCardId } from "@/lib/dashboard";
import { getDayAgenda, getOpenTasks, getRestDaysBetween } from "@/lib/data/agenda";
import { getActivityTotals, getGamification } from "@/lib/data/gamification";
import { getHabitsWithLogs } from "@/lib/data/habits";
import { getLegacyItems } from "@/lib/data/legacy";
import { getNutritionKit } from "@/lib/data/nutrition";
import { getHydrationTotal, getReadiness, getSleepFor } from "@/lib/data/recovery";
import { getWeeklySummary } from "@/lib/data/summary";
import { getActiveSession, getPlansWithItems, getSessionsBetween } from "@/lib/data/training";
import { addDays, startOfWeek } from "@/lib/dates";
import { achievements } from "@/lib/gamification/engine";

const skip = <T>(value: T) => Promise.resolve(value);

/**
 * Dados da tela Hoje, só para os cartões visíveis: esconder um cartão também deixa a tela mais
 * leve. A agenda do dia (base do cabeçalho e de vários cartões) e o aviso de conteúdo antigo
 * sempre entram.
 */
export async function loadToday(ctx: Pick<AppContext, "user" | "profile" | "today" | "sleep">, cards: ReadonlySet<DashboardCardId>) {
  const { user, profile, today, sleep } = ctx;
  const has = (...ids: DashboardCardId[]) => ids.some((id) => cards.has(id));
  const weekStart = startOfWeek(today);
  const weekEnd = addDays(weekStart, 6);
  const historyStart = addDays(weekStart, -35);
  const weekAgo = addDays(today, -7);

  const [day, legacy, openTasks, habitList, water, readinessData, lastNight, activeSession, kit, week, prevWeek, recentSessions, plans, weekRests, game, totalsWeekAgo] = await Promise.all([
    getDayAgenda(user.id, profile, today),
    getLegacyItems(user.id, profile),
    has("tarefas") ? getOpenTasks(user.id) : skip(null),
    has("progresso", "habitos", "semana") ? getHabitsWithLogs(user.id, weekStart, weekEnd) : skip(null),
    has("progresso", "agua") ? getHydrationTotal(user.id, today) : skip(null),
    has("sono") ? getReadiness(user.id, today, sleep.min) : skip(null),
    has("sono", "acoes") ? getSleepFor(user.id, today) : skip(null),
    has("treino", "acoes") ? getActiveSession(user.id) : skip(null),
    has("refeicao") ? getNutritionKit(user.id, profile, today) : skip(null),
    has("semana") ? getWeeklySummary(user.id, profile, today, today, sleep) : skip(null),
    has("semana") ? getWeeklySummary(user.id, profile, weekAgo, weekAgo, sleep) : skip(null),
    has("progresso", "treino", "semana") ? getSessionsBetween(user.id, historyStart, weekEnd) : skip(null),
    has("treino", "acoes") ? getPlansWithItems(user.id, true) : skip(null),
    has("semana") ? getRestDaysBetween(user.id, weekStart, weekEnd) : skip(null),
    has("conquistas") ? getGamification(user.id, profile, today, sleep) : skip(null),
    has("conquistas") ? getActivityTotals(user.id, profile.hydrationGoalMl, weekAgo) : skip(null),
  ]);

  // Conquistas desbloqueadas nos últimos 7 dias: as de hoje que ainda não estavam completas uma semana atrás.
  let recentAchievements: NonNullable<typeof game>["achievements"] = [];
  if (game && totalsWeekAgo) {
    const before = new Set(achievements(totalsWeekAgo, game.days, game.start, weekAgo).filter((a) => a.unlocked).map((a) => a.key));
    recentAchievements = game.achievements.filter((a) => a.unlocked && !before.has(a.key));
  }

  return { weekStart, weekEnd, historyStart, day, legacy, openTasks, habitList, water, readinessData, lastNight, activeSession, kit, week, prevWeek, recentSessions, plans, weekRests, game, recentAchievements };
}

export type TodayData = Awaited<ReturnType<typeof loadToday>>;
