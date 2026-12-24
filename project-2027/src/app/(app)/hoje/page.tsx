import { BedDouble, Bell, CalendarDays, CheckCircle2, ChefHat, Droplet, Dumbbell, Flag, Gauge, ListChecks, Moon, Plus, SlidersHorizontal, Sparkles, TrendingUp, Trophy } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { StatTile } from "@/components/charts/stat-tile";
import { LegacyReview } from "@/app/(app)/_legacy/legacy-review";
import { ActiveSessionNotice } from "@/components/features/active-session";
import { AgendaTimeline } from "@/components/features/agenda-timeline";
import { CheckinForm } from "@/components/features/checkin-form";
import { Countdown } from "@/components/features/countdown";
import { DailyProgressView } from "@/components/features/daily-progress";
import { HabitTracker } from "@/components/features/habit-tracker";
import { ReadinessRing } from "@/components/features/readiness-view";
import { SleepForm } from "@/components/features/sleep-form";
import { StartWorkoutButton } from "@/components/features/start-workout";
import { TaskCheckbox } from "@/components/features/task-item";
import { WaterTracker } from "@/components/features/water-tracker";
import { WeekStrip, type WeekDayInfo } from "@/components/features/week-strip";
import { MissionsCard } from "@/components/gamification/missions-card";
import { LinkButton } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { SheetButton } from "@/components/ui/sheet";
import { getContext } from "@/lib/context";
import { computeDailyProgress } from "@/lib/daily-progress";
import { dashboardLayout, type DashboardCardId } from "@/lib/dashboard";
import { isGymDay, planForWeekday } from "@/lib/data/agenda";
import { suggestForSlot } from "@/lib/data/nutrition";
import { prepDayInfo } from "@/lib/data/summary";
import { loadToday } from "@/lib/data/today";
import { addDays, eachDay, formatDateFull, formatDateLong, formatDayMonth, formatDuration, greeting, relativeDayLabel, weekdayLong, weekdayOf, zonedNow, zonedToUtc } from "@/lib/dates";
import { DEFAULT_WATER_CONTAINERS } from "@/lib/hydration";
import { wantsFirstSteps } from "@/lib/first-steps";
import { countUnread } from "@/lib/notifications";
import { daySchedule, nextMeal, SLOT_LABEL } from "@/lib/nutrition/slots";
import { plural } from "@/lib/plural";
import { firstSteps } from "@/lib/support";
import { RecipeThumb } from "../nutricao/_components/recipe-art";
import { FirstStepsCard } from "./_cards/first-steps";
import { QuickActionsCard } from "./_cards/quick-actions";
import { DashboardCustomizer } from "./_components/dashboard-customizer";

export const metadata: Metadata = { title: "Hoje" };

const SLEEP_QUALITY = ["", "muito ruim", "ruim", "regular", "boa", "excelente"];

function sleepLabel(min: number | null): string {
  if (min === null) return "—";
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return `${h}h${String(m).padStart(2, "0")}`;
}

/** Cartões largos ocupam as duas colunas no computador; no celular tudo fica em uma coluna. */
const WIDE: ReadonlySet<DashboardCardId> = new Set(["progresso", "acoes", "marco", "semana"]);

export default async function TodayPage() {
  const ctx = await getContext();
  const { user, profile, now, nowMs, today, tz, sleep } = ctx;
  const layout = dashboardLayout(profile.uiPrefs);
  const visible = layout.order.filter((id) => !layout.hidden.has(id));
  // Não lidas: a mesma consulta do layout (memorizada na renderização), sem custo extra.
  const [data, unread, steps] = await Promise.all([
    loadToday(ctx, new Set(visible)),
    countUnread(user.id),
    // Só para quem está chegando: as outras contas não fazem esta consulta.
    wantsFirstSteps(profile, nowMs) ? firstSteps(user.id) : [],
  ]);
  const { day, weekStart, weekEnd, historyStart } = data;
  const weekDays = eachDay(weekStart, weekEnd);

  const firstName = user.name.split(" ")[0];
  const journey = prepDayInfo(profile, today);

  // Próxima refeição (ou o café de amanhã depois da última do dia).
  const schedule = daySchedule(profile.mealTimes, day.gymDay);
  const upcoming = nextMeal(schedule, now.minutes);
  const mealSlot = upcoming?.slot ?? "cafe_da_manha";
  const mealTime = upcoming?.time ?? profile.mealTimes.cafe_da_manha.time;
  const plannedMeal = upcoming ? day.items.find((i) => i.key === `meal:${today}:${upcoming.slot}`)?.meta : null;
  const suggestion = data.kit ? suggestForSlot(data.kit, mealSlot, { limit: 1 })[0] : undefined;

  // Treino.
  const plans = data.plans ?? [];
  const todayPlan = day.plan ? (plans.find((p) => p.id === day.plan!.id) ?? null) : null;
  let nextGym: { date: string; planName: string | null } | null = null;
  if (!day.gymDay || day.sessionDone) {
    for (let i = 1; i <= 7; i++) {
      const d = addDays(today, i);
      if (profile.gymDays.includes(weekdayOf(d))) {
        nextGym = { date: d, planName: planForWeekday(plans, weekdayOf(d))?.name ?? null };
        break;
      }
    }
  }
  const recentSessions = data.recentSessions ?? [];
  const doneSession = recentSessions.find((s) => s.date === today) ?? null;

  // Hábitos de hoje (pendentes primeiro na lista).
  const habitList = data.habitList ?? [];
  const todayWeekday = weekdayOf(today);
  const habitsToday = habitList.filter((h) => h.targetDays.includes(todayWeekday));
  const habitsDoneToday = habitsToday.filter((h) => h.doneDates.includes(today)).length;
  const habitsPending = habitsToday.length - habitsDoneToday;

  // Progresso do dia.
  const mealItems = day.items.filter((i) => i.kind === "refeicao");
  const progress = computeDailyProgress({
    waterMl: data.water ?? 0,
    waterGoalMl: profile.hydrationGoalMl,
    habitsDone: habitsDoneToday,
    habitsTarget: habitsToday.length,
    mealsDone: mealItems.filter((i) => i.done).length,
    mealsPlanned: mealItems.length,
    workout: day.sessionDone || doneSession ? "feito" : day.restDay ? "descanso" : day.gymDay ? "pendente" : "livre",
    workoutTime: profile.gymTime,
  });

  const remainingItems = day.items.filter((i) => i.allDay || !i.start || (i.end ?? i.start) >= now.time);
  const showMilestone = Boolean(profile.returnDate) && journey.daysToReturn !== null && journey.daysToReturn >= 0;

  function card(id: DashboardCardId): ReactNode {
    switch (id) {
      case "progresso":
        return (
          <Card className="overflow-hidden">
            <div className="pointer-events-none absolute -left-20 -top-24 size-72 rounded-full bg-accent/10 blur-3xl" aria-hidden />
            <CardHeader
              label="Progresso de hoje"
              icon={<Gauge className="size-3.5" />}
              title={progress.parts.length > 0 ? `${progress.completed} de ${progress.parts.length} metas concluídas` : undefined}
            />
            <CardBody className="pt-4">
              <DailyProgressView progress={progress} />
            </CardBody>
          </Card>
        );

      case "acoes":
        return (
          <QuickActionsCard
            today={today}
            container={profile.waterContainers[0] ?? DEFAULT_WATER_CONTAINERS[0]!}
            activeSessionId={data.activeSession?.id ?? null}
            todayPlanId={todayPlan?.id ?? null}
            mealSlot={mealSlot}
            sleepMissing={!data.lastNight && now.hour >= 5 && now.hour < 12}
            defaults={{ bedtime: profile.sleepTime, wakeTime: profile.wakeTime }}
          />
        );

      case "marco":
        if (!showMilestone || !profile.returnDate) return null;
        return (
          <Card className="overflow-hidden">
            <div className="pointer-events-none absolute -right-16 -top-24 size-72 rounded-full bg-accent/10 blur-3xl" aria-hidden />
            <CardHeader label="Marco pessoal" icon={<Flag className="size-3.5" />} href="/ajustes#marco" hrefLabel="Ajustar" />
            <CardBody className="flex flex-col gap-4 pt-4 sm:flex-row sm:items-end sm:justify-between">
              <Countdown targetIso={zonedToUtc(profile.returnDate, profile.returnTime, tz).toISOString()} initialNowIso={new Date(nowMs).toISOString()} />
              <div className="sm:text-right">
                <p className="text-[15px] font-medium text-fg">{profile.returnLabel}</p>
                <p className="text-sm text-muted">
                  {weekdayLong(weekdayOf(profile.returnDate)).replace(/^./, (c) => c.toUpperCase())}, {formatDateFull(profile.returnDate)} · {profile.returnTime}
                </p>
              </div>
            </CardBody>
          </Card>
        );

      case "treino":
        return (
          <Card>
            <CardHeader label={day.gymDay && !day.sessionDone ? "Treino de hoje" : "Próximo treino"} icon={<Dumbbell className="size-3.5" />} href="/treino" hrefLabel="Treinos" />
            <CardBody>
              {data.activeSession ? (
                <ActiveSessionNotice session={data.activeSession} today={today} timeZone={tz} nowMs={nowMs} compact />
              ) : day.gymDay && !day.sessionDone ? (
                <div>
                  <p className="num text-3xl font-bold uppercase leading-none">{todayPlan?.name ?? "Treino livre"}</p>
                  <p className="mt-2 text-sm text-muted">
                    Hoje às {profile.gymTime} · {formatDuration(profile.gymDurationMin)}
                    {todayPlan ? ` · ${plural(todayPlan.items.length, "exercício", "exercícios")}` : ""}
                  </p>
                  {todayPlan?.focus && <p className="mt-1 text-sm text-dim">{todayPlan.focus}</p>}
                  <div className="mt-4 flex flex-wrap gap-2">
                    <StartWorkoutButton planId={todayPlan?.id} />
                    {todayPlan && (
                      <LinkButton href={`/treino/fichas/${todayPlan.id}`} variant="secondary">
                        Ver ficha
                      </LinkButton>
                    )}
                  </div>
                  {!todayPlan && plans.length === 0 && (
                    <p className="mt-3 text-xs text-dim">
                      Nenhuma ficha ainda.{" "}
                      <Link href="/treino/fichas" className="text-accent-bright underline decoration-accent-bright/40 underline-offset-2 hover:decoration-accent-bright">
                        Cadastrar a ficha da academia
                      </Link>{" "}
                      ou{" "}
                      <Link href="/treino/importar" className="text-accent-bright underline decoration-accent-bright/40 underline-offset-2 hover:decoration-accent-bright">
                        importar
                      </Link>
                      .
                    </p>
                  )}
                </div>
              ) : doneSession ? (
                <div>
                  <p className="flex items-center gap-2 text-ok">
                    <CheckCircle2 className="size-5" /> <span className="text-sm font-semibold">Treino de hoje concluído</span>
                  </p>
                  <Link href={`/treino/resumo/${doneSession.id}`} className="num mt-2 block text-3xl font-bold uppercase leading-none hover:underline">
                    {doneSession.planName}
                  </Link>
                  <p className="mt-2 text-sm text-muted">
                    {plural(doneSession.summary.completedSets, "série", "séries")} · {plural(doneSession.summary.exercises, "exercício", "exercícios")}
                    {doneSession.summary.volumeKg > 0 ? ` · ${doneSession.summary.volumeKg.toLocaleString("pt-BR")} kg de volume` : ""}
                  </p>
                  {nextGym && (
                    <p className="mt-3 text-xs text-dim">
                      Próximo: {relativeDayLabel(nextGym.date, today)}, {profile.gymTime}
                      {nextGym.planName ? ` — ${nextGym.planName}` : ""}
                    </p>
                  )}
                </div>
              ) : (
                <div>
                  <p className="flex items-center gap-2 text-sm font-semibold text-muted">
                    <BedDouble className="size-4" /> {day.restDay ? "Dia de descanso planejado" : "Sem treino hoje"}
                  </p>
                  {nextGym ? (
                    <>
                      <p className="num mt-2 text-3xl font-bold uppercase leading-none">{relativeDayLabel(nextGym.date, today)}</p>
                      <p className="mt-2 text-sm text-muted">
                        {profile.gymTime}
                        {nextGym.planName ? ` · ${nextGym.planName}` : ""}
                      </p>
                    </>
                  ) : (
                    <p className="mt-2 text-sm leading-relaxed text-muted">
                      {plans.length === 0 ? "Importe a ficha da academia, cadastre à mão ou use um treino pronto: a do dia aparece aqui." : "Escolha os dias de treino para a ficha do dia aparecer aqui."}
                    </p>
                  )}
                  <div className="mt-4 flex flex-wrap gap-2">
                    {plans.length === 0 ? (
                      <LinkButton href="/treino/fichas" variant="secondary" size="sm">
                        Montar meu treino
                      </LinkButton>
                    ) : (
                      !nextGym && (
                        <LinkButton href="/agenda/rotina" variant="secondary" size="sm">
                          Escolher os dias
                        </LinkButton>
                      )
                    )}
                    <StartWorkoutButton label="Treino livre" variant="ghost" size="sm" />
                  </div>
                </div>
              )}
            </CardBody>
          </Card>
        );

      case "refeicao":
        return (
          <Card>
            <CardHeader label={upcoming ? "Próxima refeição" : "Amanhã cedo"} icon={<ChefHat className="size-3.5" />} href="/nutricao" hrefLabel="Alimentação" />
            <CardBody>
              <div className="flex items-baseline justify-between gap-3">
                <p className="num text-3xl font-bold uppercase leading-none">{SLOT_LABEL[mealSlot]}</p>
                <span className="num text-2xl font-semibold text-muted">{mealTime}</span>
              </div>
              {plannedMeal ? (
                <p className="mt-3 text-[15px] text-fg">
                  Planejado: <span className="font-semibold">{plannedMeal}</span>
                </p>
              ) : suggestion ? (
                <Link
                  href={`/nutricao/receitas/${suggestion.recipe.id}`}
                  prefetch={false}
                  className="mt-3 flex items-center gap-3 rounded-2xl border border-line bg-surface-2 p-3.5 transition-colors hover:border-line-strong"
                >
                  <RecipeThumb recipe={suggestion.recipe} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[11px] font-semibold uppercase tracking-wider text-accent-bright">Sugestão{suggestion.goalHint ? ` · ${suggestion.goalHint}` : ""}</span>
                    <span className="mt-0.5 block text-[15px] font-semibold text-fg">{suggestion.recipe.title}</span>
                    <span className="mt-0.5 block text-xs text-muted">
                      {suggestion.recipe.prepMinutes} min ·{" "}
                      {suggestion.missing.length === 0
                        ? "você tem tudo em casa"
                        : `falta${suggestion.missing.length > 1 ? "m" : ""}: ${suggestion.missing.slice(0, 3).map((m) => m.name.toLowerCase()).join(", ")}`}
                    </span>
                  </span>
                </Link>
              ) : (
                <p className="mt-3 text-sm text-muted">Nenhuma receita compatível com suas preferências para este horário. Cadastre uma receita sua.</p>
              )}
              <div className="mt-4 flex flex-wrap gap-2">
                <LinkButton href="/nutricao" variant="secondary" size="sm">
                  Planejar refeições
                </LinkButton>
                <LinkButton href={`/assistente?q=${encodeURIComponent("O que posso comer agora?")}`} variant="ghost" size="sm">
                  <Sparkles className="size-3.5" /> Perguntar ao assistente
                </LinkButton>
              </div>
            </CardBody>
          </Card>
        );

      case "agua":
        return (
          <Card>
            <CardHeader label="Água" icon={<Droplet className="size-3.5" />} href="/nutricao/agua" hrefLabel="Histórico" />
            <CardBody>
              <WaterTracker total={data.water ?? 0} goal={profile.hydrationGoalMl} containers={profile.waterContainers} />
            </CardBody>
          </Card>
        );

      case "habitos":
        return (
          <Card id="habitos" className="scroll-mt-24">
            <CardHeader
              label="Hábitos"
              icon={<CheckCircle2 className="size-3.5" />}
              title={habitsToday.length === 0 ? undefined : habitsPending === 0 ? "Todos feitos hoje" : `${habitsPending} ${habitsPending === 1 ? "pendente" : "pendentes"} hoje`}
              href="/agenda/rotina"
              hrefLabel="Gerenciar"
            />
            <CardBody className="pt-1">
              {habitList.length === 0 ? (
                <EmptyState
                  compact
                  title="Nenhum hábito ainda"
                  description="Crie hábitos simples, como beber água ao acordar, ler 10 páginas ou alongar antes de dormir."
                  action={
                    <LinkButton href="/agenda/rotina" variant="soft" size="sm">
                      Criar hábito
                    </LinkButton>
                  }
                />
              ) : (
                <HabitTracker
                  habits={[...habitList]
                    .sort((a, b) => Number(a.doneDates.includes(today) || !a.targetDays.includes(todayWeekday)) - Number(b.doneDates.includes(today) || !b.targetDays.includes(todayWeekday)))
                    .map((h) => ({ id: h.id, name: h.name, targetDays: h.targetDays, doneDates: h.doneDates }))}
                  days={weekDays}
                  today={today}
                />
              )}
            </CardBody>
          </Card>
        );

      case "agenda":
        return (
          <Card>
            <CardHeader label="Compromissos de hoje" icon={<CalendarDays className="size-3.5" />} href={`/agenda?d=${today}`} hrefLabel="Agenda" />
            <CardBody className="pt-2">
              <AgendaTimeline items={remainingItems.slice(0, 8)} nowTime={now.time} compact emptyText="Nada mais para hoje. Bom descanso!" />
              {remainingItems.length > 8 && (
                <Link href={`/agenda?d=${today}`} className="mt-2 block text-center text-xs font-semibold text-accent-bright">
                  +{plural(remainingItems.length - 8, "item", "itens")}
                </Link>
              )}
            </CardBody>
          </Card>
        );

      case "sono": {
        const readiness = data.readinessData?.readiness;
        const hasCheckin = data.readinessData?.hasCheckin ?? false;
        const night = data.lastNight;
        return (
          <Card>
            <CardHeader label="Sono e disposição" icon={<Moon className="size-3.5" />} href="/recuperacao" hrefLabel="Recuperação" />
            <CardBody>
              <div className="mb-4 flex items-center justify-between gap-3 rounded-2xl border border-line bg-surface-2 px-4 py-3">
                {night ? (
                  <div>
                    <p className="text-xs text-muted">Última noite</p>
                    <p className="text-[15px] font-semibold text-fg">
                      <span className="num text-xl">{sleepLabel(night.durationMin)}</span>
                      {night.quality ? <span className="ml-1.5 text-sm font-medium text-muted">· {SLEEP_QUALITY[night.quality]}</span> : null}
                    </p>
                    <p className="text-[11px] text-dim">
                      {night.durationMin >= sleep.min * 60 && night.durationMin <= sleep.max * 60 ? `Dentro da faixa de ${sleep.min} a ${sleep.max} h` : `Faixa recomendada: ${sleep.min} a ${sleep.max} h`}
                    </p>
                  </div>
                ) : (
                  <p className="flex items-center gap-2 text-sm text-muted">
                    <Moon className="size-4 text-accent" aria-hidden /> Sono de hoje não registrado
                  </p>
                )}
                <SheetButton title="Como foi sua noite?" label={night ? "Editar" : "Registrar"} variant={night ? "ghost" : "soft"} size="sm">
                  <SleepForm
                    date={today}
                    maxDate={today}
                    defaults={night ? { bedtime: night.bedtime, wakeTime: night.wakeTime, quality: night.quality ?? undefined, notes: night.notes } : { bedtime: profile.sleepTime, wakeTime: profile.wakeTime }}
                  />
                </SheetButton>
              </div>
              {readiness && (hasCheckin || readiness.score !== null) ? (
                <div className="flex items-center gap-5">
                  <ReadinessRing readiness={readiness} />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm leading-relaxed text-fg">{readiness.recommendations[0] ?? "Faça o check-in para completar a análise."}</p>
                    <SheetButton title="Check-in de hoje" label={hasCheckin ? "Atualizar check-in" : "Fazer check-in"} variant="secondary" size="sm" className="mt-3">
                      <CheckinForm />
                    </SheetButton>
                  </div>
                </div>
              ) : (
                <div>
                  <p className="text-[15px] font-medium text-fg">Como você está hoje?</p>
                  <p className="mt-1 text-sm leading-relaxed text-muted">Um check-in de 20 segundos (energia, dor muscular, humor e estresse) e o sono da noite mostram se é dia de puxar mais ou de pegar leve.</p>
                  <SheetButton title="Check-in de hoje" label="Fazer check-in" className="mt-4" size="sm">
                    <CheckinForm />
                  </SheetButton>
                </div>
              )}
            </CardBody>
          </Card>
        );
      }

      case "conquistas": {
        const game = data.game;
        if (!game) return null;
        const unlocked = game.achievements.filter((a) => a.unlocked).length;
        const next = game.achievements.filter((a) => !a.unlocked).sort((a, b) => b.current / b.target - a.current / a.target)[0];
        return (
          <div className="space-y-4">
            <MissionsCard level={game.level} streak={game.streak} missions={game.missions} />
            <Card>
              <CardHeader label="Conquistas" icon={<Trophy className="size-3.5" />} title={`${unlocked} de ${game.achievements.length} desbloqueadas`} href="/evolucao/conquistas" hrefLabel="Ver todas" />
              <CardBody className="pt-3">
                {data.recentAchievements.length > 0 ? (
                  <ul className="space-y-2" aria-label="Desbloqueadas nos últimos 7 dias">
                    {data.recentAchievements.slice(0, 3).map((a) => (
                      <li key={a.key} className="flex items-center gap-3 rounded-2xl border border-accent-line bg-accent-soft/50 px-3 py-2.5">
                        <Trophy className="size-4 shrink-0 text-gold" aria-hidden />
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-semibold text-fg">{a.title}</span>
                          <span className="block truncate text-xs text-muted">Nova esta semana · {a.description}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-muted">Nenhuma conquista nova nos últimos 7 dias.</p>
                )}
                {next && (
                  <div className="mt-4">
                    <div className="flex items-baseline justify-between gap-2 text-xs">
                      <span className="font-semibold text-fg">Próxima: {next.title}</span>
                      <span className="num text-muted">
                        {next.current}/{next.target}
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-4" role="img" aria-label={`${next.current} de ${next.target}`}>
                      <div className="progress-grow h-full rounded-full bg-accent" style={{ width: `${Math.round((next.current / next.target) * 100)}%` }} />
                    </div>
                  </div>
                )}
              </CardBody>
            </Card>
          </div>
        );
      }

      case "semana": {
        const week = data.week;
        const prevWeek = data.prevWeek;
        if (!week || !prevWeek) return null;
        const restDates = new Set((data.weekRests ?? []).map((r) => r.date));
        const sessionDates = new Set(recentSessions.map((s) => s.date));
        const weekInfo: WeekDayInfo[] = weekDays.map((d) => {
          const targets = habitList.filter((h) => h.targetDays.includes(weekdayOf(d)) && zonedNow(tz, h.createdAt).date <= d);
          return {
            date: d,
            gymPlanned: isGymDay(profile, d, restDates),
            workoutDone: sessionDates.has(d),
            rest: restDates.has(d),
            habits: targets.length === 0 || d > today ? null : targets.filter((h) => h.doneDates.includes(d)).length / targets.length,
          };
        });
        const weekBars = Array.from({ length: 6 }, (_, i) => {
          const start = addDays(historyStart, i * 7);
          const end = addDays(start, 6);
          return { start, label: i === 5 ? "Esta" : formatDayMonth(start), count: recentSessions.filter((s) => s.date >= start && s.date <= end).length };
        });
        const barMax = Math.max(3, ...weekBars.map((b) => b.count));
        let streak = 0;
        for (let i = weekBars.length - 1; i >= 0; i--) {
          if (weekBars[i].count > 0) streak++;
          else if (i === weekBars.length - 1) continue;
          else break;
        }
        const delta = (a: number | null, b: number | null) => (a === null || b === null ? null : a - b);
        const habitPct = week.habitsTarget > 0 ? Math.round((week.habitsDone / week.habitsTarget) * 100) : null;
        const prevHabitPct = prevWeek.habitsTarget > 0 ? Math.round((prevWeek.habitsDone / prevWeek.habitsTarget) * 100) : null;
        const vsLabel = "vs. semana passada";
        return (
          <Card>
            <CardHeader label="Resumo da semana" icon={<TrendingUp className="size-3.5" />} title={`${formatDayMonth(weekStart)} a ${formatDayMonth(weekEnd)}`} href="/evolucao" hrefLabel="Evolução" />
            <CardBody className="pt-4">
              <WeekStrip days={weekInfo} today={today} />
              <div className="mt-6 grid gap-6 lg:grid-cols-2">
                <div>
                  <div className="mb-2 flex items-baseline justify-between gap-3">
                    <p className="text-xs font-semibold text-muted">Treinos por semana</p>
                    <p className="text-xs text-dim">{streak > 0 ? `${streak} ${streak === 1 ? "semana ativa" : "semanas ativas seguidas"}` : "Comece a sua sequência esta semana"}</p>
                  </div>
                  <ol className="flex h-24 items-end gap-2" aria-label="Treinos concluídos nas últimas 6 semanas">
                    {weekBars.map((b, i) => (
                      <li key={b.start} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5">
                        <span className="sr-only">{`Semana de ${formatDayMonth(b.start)}: ${b.count} ${b.count === 1 ? "treino" : "treinos"}`}</span>
                        <span aria-hidden className="num text-xs font-semibold text-muted">
                          {b.count}
                        </span>
                        <span
                          className={i === weekBars.length - 1 ? "bar-grow w-full rounded-lg bg-accent" : "bar-grow w-full rounded-lg bg-accent/35"}
                          style={{ height: `${Math.max(4, Math.round((b.count / barMax) * 64))}px` }}
                        />
                        <span aria-hidden className="text-[10px] text-dim">
                          {b.label}
                        </span>
                      </li>
                    ))}
                  </ol>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <StatTile
                    label="Treinos"
                    value={week.sessionsDone}
                    unit={`de ${week.sessionsPlanned}`}
                    delta={week.sessionsDone + prevWeek.sessionsDone > 0 ? { value: week.sessionsDone - prevWeek.sessionsDone, label: vsLabel } : null}
                  />
                  <StatTile
                    label="Hábitos"
                    value={habitPct === null ? "—" : habitPct}
                    unit={habitPct === null ? undefined : "%"}
                    delta={habitPct !== null && prevHabitPct !== null && habitPct + prevHabitPct > 0 ? { value: habitPct - prevHabitPct, label: vsLabel, format: (v) => `${v} p.p.` } : null}
                    hint={week.habitsTarget > 0 ? `${week.habitsDone} de ${week.habitsTarget} marcações` : "Sem hábitos ativos"}
                  />
                  <StatTile
                    label="Água por dia"
                    value={week.hydrationAvgMl === null ? "—" : (week.hydrationAvgMl / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}
                    unit={week.hydrationAvgMl === null ? undefined : "L"}
                    delta={(() => {
                      const d = delta(week.hydrationAvgMl, prevWeek.hydrationAvgMl);
                      return d === null ? null : { value: Math.round(d / 100) / 10, label: vsLabel, format: (v: number) => `${v.toLocaleString("pt-BR")} L` };
                    })()}
                    hint={week.hydrationDaysLogged > 0 ? `Meta batida em ${week.hydrationDaysOnGoal} de ${week.hydrationDaysLogged} dias` : "Sem registros"}
                  />
                  <StatTile
                    label="Sono médio"
                    value={sleepLabel(week.sleepAvgMin)}
                    delta={week.sleepAvgMin !== null && prevWeek.sleepAvgMin !== null ? { value: Math.round(week.sleepAvgMin - prevWeek.sleepAvgMin), label: vsLabel, format: (v) => `${Math.round(v)} min` } : null}
                    hint={week.nightsLogged === 0 ? "Sem registros de sono" : `${week.nightsInRange} de ${week.nightsLogged} noites entre ${sleep.min} e ${sleep.max} h`}
                  />
                </div>
              </div>
              <p className="mt-4 text-[11px] text-dim">Comparação com o mesmo período da semana passada, calculada apenas com os seus registros.</p>
            </CardBody>
          </Card>
        );
      }

      case "tarefas": {
        const openTasks = data.openTasks ?? [];
        const focusTasks = openTasks
          .filter((t) => !t.dueDate || t.dueDate <= today)
          .sort((a, b) => {
            const rank = (t: typeof a) => (t.dueDate && t.dueDate < today ? 0 : t.dueDate === today ? 1 : 2);
            return rank(a) - rank(b) || a.priority - b.priority || (a.dueTime ?? "99").localeCompare(b.dueTime ?? "99");
          });
        const visibleTasks = focusTasks.slice(0, 5);
        return (
          <Card>
            <CardHeader label="Tarefas" icon={<ListChecks className="size-3.5" />} href="/agenda/tarefas" hrefLabel="Todas" />
            <CardBody className="pt-2">
              {visibleTasks.length === 0 ? (
                <EmptyState compact title="Tudo em dia" description="Nenhuma tarefa pendente para hoje." />
              ) : (
                <div className="divide-y divide-line">
                  {visibleTasks.map((t) => (
                    <TaskCheckbox
                      key={t.id}
                      today={today}
                      task={{ id: t.id, title: t.title, dueDate: t.dueDate, dueTime: t.dueTime, priority: t.priority, category: t.category, repeat: t.repeat, completed: false, createdBy: t.createdBy }}
                    />
                  ))}
                </div>
              )}
              {focusTasks.length > visibleTasks.length && <p className="mt-2 text-xs text-dim">+{plural(focusTasks.length - visibleTasks.length, "tarefa pendente", "tarefas pendentes")}</p>}
              <LinkButton href="/agenda/tarefas?nova=1" variant="ghost" size="sm" className="-ml-2 mt-2">
                <Plus className="size-4" /> Nova tarefa
              </LinkButton>
            </CardBody>
          </Card>
        );
      }
    }
  }

  const cards = visible.map((id) => ({ id, node: card(id) })).filter((c) => c.node !== null);

  return (
    <div className="space-y-4">
      <header className="mb-5 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="label-caps">{formatDateLong(today)}</p>
          <h1 className="num mt-1.5 text-[40px] font-bold uppercase leading-[0.92] tracking-tight sm:text-5xl">
            {greeting(now.hour)}, {firstName}
          </h1>
          <p className="mt-2 text-sm text-muted">
            {journey.dayNumber !== null ? `Dia ${journey.dayNumber} da sua jornada` : `Sua jornada começa em ${formatDateFull(profile.prepStartDate)}`}
            {day.restDay ? " · Dia de descanso" : day.gymDay ? " · Dia de treino" : ""}
          </p>
        </div>
        <div className="mt-1 flex shrink-0 items-center gap-2">
          <LinkButton
            href="/notificacoes"
            variant="secondary"
            size="icon"
            className="relative"
            aria-label={unread > 0 ? `Notificações: ${unread === 1 ? "1 não lida" : `${unread} não lidas`}` : "Notificações"}
            title="Notificações"
          >
            <Bell className="size-[18px]" aria-hidden />
            {unread > 0 && (
              <span className="absolute -right-1.5 -top-1.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-accent px-1 text-[11px] font-bold text-bg ring-2 ring-bg" aria-hidden>
                {unread > 99 ? "99+" : unread}
              </span>
            )}
          </LinkButton>
          <SheetButton
            title="Personalizar o painel"
            description="Escolha os cartões da tela Hoje e a ordem em que aparecem."
            ariaLabel="Personalizar o painel"
            icon={<SlidersHorizontal className="size-4" />}
            variant="secondary"
            size="icon"
            className="shrink-0"
          >
            <DashboardCustomizer order={layout.order} hidden={[...layout.hidden]} />
          </SheetButton>
        </div>
      </header>

      <LegacyReview items={data.legacy} />
      <FirstStepsCard steps={steps} />

      {cards.length === 0 ? (
        <Card>
          <EmptyState title="Painel vazio" description="Todos os cartões estão escondidos. Use “Personalizar o painel” para escolher o que aparece aqui." />
        </Card>
      ) : (
        <div className="grid grid-flow-row-dense grid-cols-1 gap-4 lg:grid-cols-2">
          {cards.map(({ id, node }, index) => (
            <div key={id} data-card={id} className={WIDE.has(id) ? "card-enter lg:col-span-2" : "card-enter"} style={{ animationDelay: `${Math.min(index, 6) * 30}ms` }}>
              {node}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
