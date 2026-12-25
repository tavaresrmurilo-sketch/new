import type { Metadata } from "next";
import { LegacyReview } from "@/app/(app)/_legacy/legacy-review";
import { ActiveSessionNotice } from "@/components/features/active-session";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { getContext } from "@/lib/context";
import { computeDailyProgress } from "@/lib/daily-progress";
import { DASHBOARD_CARDS, dashboardLayout, type DashboardCardId, type DashboardZone } from "@/lib/dashboard";
import { loadToday } from "@/lib/data/today";
import { weekdayOf } from "@/lib/dates";
import { wantsFirstSteps } from "@/lib/first-steps";
import { countUnread } from "@/lib/notifications";
import { daySchedule, slotForNow } from "@/lib/nutrition/slots";
import { mealViews, nextOpenMeal } from "@/lib/routine";
import { firstSteps } from "@/lib/support";
import { FirstStepsCard } from "./_cards/first-steps";
import { HomeHeader } from "./_cards/header";
import { MealsPanel } from "./_cards/meals";
import { overviewCard } from "./_cards/overview";
import { QuickActionsCard } from "./_cards/quick-actions";
import { RoutineSection } from "./_cards/routine";
import { WaterPanel } from "./_components/water-panel";

export const metadata: Metadata = { title: "Hoje" };

const ZONE = new Map<DashboardCardId, DashboardZone>(DASHBOARD_CARDS.map((c) => [c.id, c.zone]));

export default async function TodayPage() {
  const ctx = await getContext();
  const { user, profile, now, nowMs, today, tz } = ctx;
  const layout = dashboardLayout(profile.uiPrefs);
  const order = layout.order.filter((id) => !layout.hidden.has(id));
  const visible = new Set(order);
  // Não lidas: a mesma consulta do layout (memorizada na renderização), sem custo extra.
  const [data, unread, steps] = await Promise.all([
    loadToday(ctx, visible),
    countUnread(user.id),
    // Só para quem está chegando: as outras contas não fazem esta consulta.
    wantsFirstSteps(profile, nowMs) ? firstSteps(user.id) : [],
  ]);
  const { day, activeSession } = data;

  const schedule = daySchedule(profile.mealTimes, day.gymDay);
  const views = mealViews(schedule, day.meals, data.foodEntries ?? [], profile.mealTimes);
  const habits = (data.habitList ?? []).filter((h) => h.targetDays.includes(weekdayOf(today)));
  const trained = day.sessionDone || (data.recentSessions ?? []).some((s) => s.date === today);
  const progress = computeDailyProgress({
    waterMl: data.water ?? 0,
    waterGoalMl: profile.hydrationGoalMl,
    habitsDone: habits.filter((h) => h.doneDates.includes(today)).length,
    habitsTarget: habits.length,
    mealsDone: views.filter((v) => v.done).length,
    mealsPlanned: views.length,
    workout: trained ? "feito" : day.restDay ? "descanso" : day.gymDay ? "pendente" : "livre",
    workoutTime: profile.gymTime,
  });

  const panels = visible.has("agua") || visible.has("refeicao");
  const below = order.filter((id) => ZONE.get(id) === "abaixo").map((id) => ({ id, node: overviewCard(id, ctx, data, progress) })).filter((c) => c.node !== null);
  const beside = below.length > 0;
  const main = order.some((id) => ZONE.get(id) !== "abaixo") || steps.length > 0 || data.legacy.length > 0;

  return (
    <div className="space-y-4">
      <HomeHeader ctx={ctx} day={day} unread={unread} layout={layout} />
      {activeSession && <ActiveSessionNotice session={activeSession} today={today} timeZone={tz} nowMs={nowMs} compact />}

      {visible.size === 0 ? (
        <Card>
          <EmptyState title="Painel vazio" description="Tudo está escondido. Use “Personalizar o painel” para escolher o que aparece aqui." />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-x-6 gap-y-5 lg:grid-cols-12 lg:items-start">
          {main && (
            <div className={beside ? "min-w-0 space-y-4 lg:col-span-7" : "min-w-0 space-y-4 lg:col-span-12"}>
              {panels && (
                <div className={visible.has("agua") && visible.has("refeicao") ? "grid grid-cols-2 gap-2.5 sm:gap-4" : "grid grid-cols-1"}>
                  {visible.has("agua") && (
                    <div data-card="agua" className="min-w-0">
                      <WaterPanel total={data.water ?? 0} goal={profile.hydrationGoalMl} containers={profile.waterContainers} />
                    </div>
                  )}
                  {visible.has("refeicao") && (
                    <div data-card="refeicao" className="min-w-0">
                      <MealsPanel views={views} next={nextOpenMeal(views, now.minutes)} fallback={slotForNow(schedule, now.minutes)} today={today} />
                    </div>
                  )}
                </div>
              )}
              <LegacyReview items={data.legacy} />
              <FirstStepsCard steps={steps} />
              {visible.has("acoes") && (
                <div data-card="acoes">
                  <QuickActionsCard
                    today={today}
                    activeSessionId={activeSession?.id ?? null}
                    todayPlanId={day.plan?.id ?? null}
                    sleepMissing={!data.lastNight && now.hour >= 5 && now.hour < 12}
                    defaults={{ bedtime: profile.sleepTime, wakeTime: profile.wakeTime }}
                    googleConnected={data.googleConnected}
                  />
                </div>
              )}
              <RoutineSection ctx={ctx} data={data} views={views} visible={visible} />
            </div>
          )}
          {beside && (
            <div className={main ? "min-w-0 space-y-4 lg:col-span-5" : "min-w-0 space-y-4 lg:col-span-12"}>
              {below.map(({ id, node }) => (
                <div key={id} data-card={id}>
                  {node}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
