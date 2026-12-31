import { SlidersHorizontal } from "lucide-react";
import type { Metadata } from "next";
import { LegacyReview } from "@/app/(app)/_legacy/legacy-review";
import { ActiveSessionNotice } from "@/components/features/active-session";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { SheetButton } from "@/components/ui/sheet";
import { cn } from "@/lib/cn";
import { getContext } from "@/lib/context";
import { computeDailyProgress } from "@/lib/daily-progress";
import { DASHBOARD_CARDS, dashboardLayout, type DashboardCardId, type DashboardZone } from "@/lib/dashboard";
import { prepDayInfo } from "@/lib/data/summary";
import { loadToday } from "@/lib/data/today";
import { formatDateFull, weekdayOf } from "@/lib/dates";
import { wantsFirstSteps } from "@/lib/first-steps";
import { isEnabled } from "@/lib/flags";
import { daySchedule, slotForNow } from "@/lib/nutrition/slots";
import { isMinorOrUnknown } from "@/lib/profile-options";
import { wantsRenameNotice } from "@/lib/rename-notice";
import { mealViews, nextOpenMeal } from "@/lib/routine";
import { firstSteps } from "@/lib/support";
import { FirstStepsCard } from "./_cards/first-steps";
import { HomeHeader } from "./_cards/header";
import { MealsPanel } from "./_cards/meals";
import { overviewCard } from "./_cards/overview";
import { QuickActionsCard } from "./_cards/quick-actions";
import { RenameNotice } from "./_cards/rename-notice";
import { RoutineSection } from "./_cards/routine";
import { DashboardCustomizer } from "./_components/dashboard-customizer";
import { HomeTitle } from "./_components/home-title";
import { WaterPanel } from "./_components/water-panel";

export const metadata: Metadata = { title: "Hoje" };

const ZONE = new Map<DashboardCardId, DashboardZone>(DASHBOARD_CARDS.map((c) => [c.id, c.zone]));

export default async function TodayPage() {
  const ctx = await getContext();
  const { user, profile, now, nowMs, today, tz } = ctx;
  const layout = dashboardLayout(profile.uiPrefs);
  const order = layout.order.filter((id) => !layout.hidden.has(id));
  const visible = new Set(order);
  const [data, assistant, steps] = await Promise.all([
    loadToday(ctx, visible),
    isEnabled("assistente"),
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

  const nextMeal = nextOpenMeal(views, now.minutes);
  const panels = visible.has("agua") || visible.has("refeicao");
  const below = order.filter((id) => ZONE.get(id) === "abaixo").map((id) => ({ id, node: overviewCard(id, ctx, data, progress) })).filter((c) => c.node !== null);
  const actions = visible.has("acoes");
  const beside = actions || below.length > 0;
  const main = order.some((id) => ZONE.get(id) !== "abaixo" && id !== "acoes") || steps.length > 0 || data.legacy.length > 0;
  const journey = prepDayInfo(profile, today);

  return (
    <div>
      <HomeHeader ctx={ctx} />
      {wantsRenameNotice(profile) && <RenameNotice />}
      {activeSession && (
        <div className="u-mt-30">
          <ActiveSessionNotice session={activeSession} today={today} timeZone={tz} nowMs={nowMs} compact />
        </div>
      )}

      {visible.size === 0 ? (
        <Card className="u-mt-46">
          <EmptyState title="Painel vazio" description="Tudo está escondido. Use “Personalizar o painel” para escolher o que aparece aqui." />
        </Card>
      ) : (
        <div className="u-mt-47 grid grid-cols-1 gap-x-8 gap-y-[calc(40*var(--u))] lg:mt-9 lg:grid-cols-12 lg:items-start">
          {main && (
            <div className={cn("u-gap-34 flex min-w-0 flex-col", beside ? "lg:col-span-7" : "lg:col-span-12")}>
              {panels && (
                <section aria-labelledby="monitoramento-titulo">
                  <HomeTitle id="monitoramento-titulo" className="u-mb-31">
                    Monitoramento diário
                  </HomeTitle>
                  <div className={cn("grid", visible.has("agua") && visible.has("refeicao") ? "u-gap-27 grid-cols-2" : "grid-cols-1")}>
                    {visible.has("agua") && (
                      <div data-card="agua" className="min-w-0">
                        <WaterPanel total={data.water ?? 0} goal={profile.hydrationGoalMl} containers={profile.waterContainers} />
                      </div>
                    )}
                    {visible.has("refeicao") && (
                      <div data-card="refeicao" className="min-w-0">
                        <MealsPanel minor={isMinorOrUnknown(ctx.age)} />
                      </div>
                    )}
                  </div>
                </section>
              )}
              <RoutineSection ctx={ctx} data={data} views={views} visible={visible}>
                <LegacyReview items={data.legacy} />
                <FirstStepsCard steps={steps} />
              </RoutineSection>
            </div>
          )}
          {beside && (
            <div className={cn("u-gap-40 flex min-w-0 flex-col", main ? "lg:col-span-5" : "lg:col-span-12")}>
              {actions && (
                <div data-card="acoes">
                  <QuickActionsCard
                    today={today}
                    activeSessionId={activeSession?.id ?? null}
                    todayPlanId={day.plan?.id ?? null}
                    sleepMissing={!data.lastNight && now.hour >= 5 && now.hour < 12}
                    defaults={{ bedtime: profile.sleepTime, wakeTime: profile.wakeTime }}
                    googleConnected={data.googleConnected}
                    mealSlot={nextMeal?.slot ?? slotForNow(schedule, now.minutes)}
                    assistant={assistant}
                  />
                </div>
              )}
              {below.length > 0 && (
                <section aria-labelledby="acompanhamento-titulo">
                  <HomeTitle id="acompanhamento-titulo">Acompanhamento</HomeTitle>
                  <p className="num u-mt-10 u-mb-31 u-px-7 u-text-44 leading-tight text-fg">
                    {journey.dayNumber !== null ? `Dia ${journey.dayNumber} da sua jornada` : `Sua jornada começa em ${formatDateFull(profile.prepStartDate)}`}
                  </p>
                  <div className="space-y-4">
                    {below.map(({ id, node }) => (
                      <div key={id} data-card={id}>
                        {node}
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </div>
          )}
        </div>
      )}
      <div className="mt-6 flex justify-center">
        <SheetButton title="Personalizar o painel" description="Escolha o que aparece na tela Hoje." label="Personalizar o painel" icon={<SlidersHorizontal className="size-[18px]" aria-hidden />} variant="secondary">
          <DashboardCustomizer order={layout.order} hidden={[...layout.hidden]} />
        </SheetButton>
      </div>
    </div>
  );
}
