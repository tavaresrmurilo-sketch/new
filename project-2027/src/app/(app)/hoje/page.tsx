import { ArrowRight, BedDouble, CheckCircle2, ChefHat, Clock, Dumbbell, ListChecks, Moon, Plus, Sparkles } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Meter, StatTile } from "@/components/charts/stat-tile";
import { AgendaTimeline } from "@/components/features/agenda-timeline";
import { CheckinForm } from "@/components/features/checkin-form";
import { Countdown } from "@/components/features/countdown";
import { HabitTracker } from "@/components/features/habit-tracker";
import { ReadinessRing } from "@/components/features/readiness-view";
import { SleepForm } from "@/components/features/sleep-form";
import { StartWorkoutButton } from "@/components/features/start-workout";
import { TaskCheckbox } from "@/components/features/task-item";
import { WaterTracker } from "@/components/features/water-tracker";
import { LinkButton } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { SheetButton } from "@/components/ui/sheet";
import { getContext } from "@/lib/context";
import { getDayAgenda, getOpenTasks, planForWeekday } from "@/lib/data/agenda";
import { getHabitsWithLogs } from "@/lib/data/habits";
import { getNutritionKit, suggestForSlot } from "@/lib/data/nutrition";
import { getHydrationTotal, getReadiness, getSleepFor } from "@/lib/data/recovery";
import { getWeeklySummary, prepDayInfo } from "@/lib/data/summary";
import { getActiveSession, getPlansWithItems, getSessionsBetween } from "@/lib/data/training";
import { addDays, eachDay, formatDateFull, formatDateLong, formatDuration, greeting, relativeDayLabel, startOfWeek, weekdayLong, weekdayOf, zonedToUtc } from "@/lib/dates";
import { daySchedule, nextMeal, SLOT_LABEL } from "@/lib/nutrition/slots";

export const metadata: Metadata = { title: "Hoje" };

function sleepLabel(min: number | null): string {
  if (min === null) return "—";
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return `${h}h${String(m).padStart(2, "0")}`;
}

export default async function TodayPage() {
  const { user, profile, now, today, tz } = await getContext();
  const weekStart = startOfWeek(today);
  const weekDays = eachDay(weekStart, addDays(weekStart, 6));
  const lastWeekSameDay = addDays(today, -7);

  const [day, openTasks, habitList, water, readinessData, activeSession, kit, week, prevWeek, todaySessions, plans, lastNight] = await Promise.all([
    getDayAgenda(user.id, profile, today),
    getOpenTasks(user.id),
    getHabitsWithLogs(user.id, weekStart, addDays(weekStart, 6)),
    getHydrationTotal(user.id, today),
    getReadiness(user.id, today),
    getActiveSession(user.id),
    getNutritionKit(user.id, profile, today),
    getWeeklySummary(user.id, profile, today, today),
    getWeeklySummary(user.id, profile, lastWeekSameDay, lastWeekSameDay),
    getSessionsBetween(user.id, today, today),
    getPlansWithItems(user.id, true),
    getSleepFor(user.id, today),
  ]);

  const firstName = user.name.split(" ")[0];
  const prep = prepDayInfo(profile, today);

  // Próxima refeição (ou o café de amanhã depois da última do dia).
  const schedule = daySchedule(profile.mealTimes, day.gymDay);
  const upcoming = nextMeal(schedule, now.minutes);
  const mealSlot = upcoming?.slot ?? "cafe_da_manha";
  const mealTime = upcoming?.time ?? profile.mealTimes.cafe_da_manha.time;
  const plannedMeal = upcoming ? day.items.find((i) => i.key === `meal:${today}:${upcoming.slot}`)?.meta : null;
  const suggestion = suggestForSlot(kit, mealSlot, { limit: 1 })[0];

  // Próximo treino.
  const todayPlan = day.plan ? plans.find((p) => p.id === day.plan!.id) ?? null : null;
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
  const doneSession = todaySessions[0] ?? null;

  // Tarefas para agora: atrasadas, de hoje e sem data.
  const focusTasks = openTasks
    .filter((t) => !t.dueDate || t.dueDate <= today)
    .sort((a, b) => {
      const rank = (t: typeof a) => (t.dueDate && t.dueDate < today ? 0 : t.dueDate === today ? 1 : 2);
      return rank(a) - rank(b) || a.priority - b.priority || (a.dueTime ?? "99").localeCompare(b.dueTime ?? "99");
    });
  const visibleTasks = focusTasks.slice(0, 6);

  const { readiness, hasCheckin } = readinessData;
  const remainingItems = day.items.filter((i) => i.allDay || !i.start || (i.end ?? i.start) >= now.time);

  const delta = (a: number | null, b: number | null) => (a === null || b === null ? null : a - b);
  const habitPct = week.habitsTarget > 0 ? Math.round((week.habitsDone / week.habitsTarget) * 100) : null;
  const prevHabitPct = prevWeek.habitsTarget > 0 ? Math.round((prevWeek.habitsDone / prevWeek.habitsTarget) * 100) : null;
  const vsLabel = "vs. semana passada";

  return (
    <div className="space-y-4">
      <header className="mb-2">
        <p className="label-caps">{formatDateLong(today)}</p>
        <h1 className="num mt-1.5 text-[40px] font-bold uppercase leading-[0.92] tracking-tight sm:text-5xl">
          {greeting(now.hour)}, {firstName}
        </h1>
        <p className="mt-2 text-sm text-muted">
          {prep.dayNumber !== null
            ? `Dia ${prep.dayNumber} da preparação`
            : `Faltam ${prep.daysToStart} dias para o início da preparação (${formatDateFull(profile.prepStartDate)})`}
          {day.restDay ? " · Dia de descanso" : day.gymDay ? " · Dia de academia" : ""}
        </p>
      </header>

      <div className="grid gap-4 lg:grid-cols-12">
        {/* Contagem regressiva */}
        <Card className="overflow-hidden lg:col-span-7">
          <div className="pointer-events-none absolute -right-16 -top-24 size-72 rounded-full bg-accent/10 blur-3xl" aria-hidden />
          <CardHeader label="Contagem regressiva" href="/ajustes#preparacao" hrefLabel="Ajustar" />
          <CardBody className="pt-5">
            {profile.returnDate ? (
              <>
                <Countdown targetIso={zonedToUtc(profile.returnDate, profile.returnTime, tz).toISOString()} initialNowIso={new Date().toISOString()} />
                <p className="mt-5 text-[15px] font-medium text-fg">{profile.returnLabel}</p>
                <p className="text-sm text-muted">
                  {weekdayLong(weekdayOf(profile.returnDate)).replace(/^./, (c) => c.toUpperCase())}, {formatDateFull(profile.returnDate)} · {profile.returnTime}
                </p>
                {prep.progress !== null && (
                  <div className="mt-5">
                    <div className="mb-2 flex justify-between text-[11px] font-semibold text-muted">
                      <span>Preparação</span>
                      <span>{Math.round(prep.progress * 100)}% do caminho</span>
                    </div>
                    <Meter value={prep.progress} max={1} label="Progresso da preparação" />
                  </div>
                )}
              </>
            ) : (
              <EmptyState
                compact
                icon={<Clock />}
                title="Defina a data do retorno"
                description="Informe quando você volta aos treinos na piscina para ativar a contagem regressiva."
                action={
                  <LinkButton href="/ajustes#preparacao" variant="soft" size="sm">
                    Definir data
                  </LinkButton>
                }
              />
            )}
          </CardBody>
        </Card>

        {/* Prontidão / check-in */}
        <Card className="lg:col-span-5">
          <CardHeader label="Prontidão de hoje" href="/recuperacao" hrefLabel="Recuperação" />
          <CardBody>
            {hasCheckin || readiness.score !== null ? (
              <div className="flex items-center gap-5">
                <ReadinessRing readiness={readiness} />
                <div className="min-w-0 flex-1">
                  <p className="text-sm leading-relaxed text-fg">{readiness.recommendations[0] ?? "Faça o check-in para completar a análise."}</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <SheetButton title="Check-in de hoje" label={hasCheckin ? "Atualizar check-in" : "Fazer check-in"} variant="secondary" size="sm">
                      <CheckinForm />
                    </SheetButton>
                  </div>
                </div>
              </div>
            ) : (
              <div>
                <p className="text-[15px] font-medium text-fg">Como você está hoje?</p>
                <p className="mt-1 text-sm leading-relaxed text-muted">
                  Um check-in de 20 segundos (energia, dor muscular, humor e estresse) + o sono da noite geram sua prontidão do dia.
                </p>
                <SheetButton title="Check-in de hoje" label="Fazer check-in" className="mt-4" size="sm">
                  <CheckinForm />
                </SheetButton>
              </div>
            )}
            {!lastNight && now.hour >= 5 && (
              <div className="mt-5 flex items-center justify-between gap-3 rounded-2xl border border-line bg-surface-2 px-4 py-3">
                <span className="flex items-center gap-2 text-sm text-muted">
                  <Moon className="size-4 text-accent" /> Sono de hoje não registrado
                </span>
                <SheetButton title="Como foi sua noite?" label="Registrar" variant="soft" size="sm">
                  <SleepForm date={today} maxDate={today} defaults={{ bedtime: profile.sleepTime, wakeTime: profile.wakeTime }} />
                </SheetButton>
              </div>
            )}
          </CardBody>
        </Card>

        {/* Próximo treino */}
        <Card className="lg:col-span-6">
          <CardHeader label="Treino" icon={<Dumbbell className="size-3.5" />} href="/treino" hrefLabel="Treinos" />
          <CardBody>
            {activeSession ? (
              <div>
                <p className="num text-3xl font-bold uppercase leading-none">{activeSession.planName}</p>
                <p className="mt-2 text-sm text-muted">Treino em andamento desde {new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: tz }).format(activeSession.startedAt)}.</p>
                <LinkButton href={`/treino/sessao/${activeSession.id}`} className="mt-4">
                  Continuar treino <ArrowRight className="size-4" />
                </LinkButton>
              </div>
            ) : day.gymDay && !day.sessionDone ? (
              <div>
                <p className="num text-3xl font-bold uppercase leading-none">{todayPlan?.name ?? "Treino livre"}</p>
                <p className="mt-2 text-sm text-muted">
                  Hoje às {profile.gymTime} · {formatDuration(profile.gymDurationMin)}
                  {todayPlan ? ` · ${todayPlan.items.length} exercícios` : ""}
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
                    Nenhuma ficha cadastrada para hoje. <Link href="/treino/fichas" className="text-accent-bright hover:underline">Criar ou importar fichas</Link>
                  </p>
                )}
              </div>
            ) : doneSession ? (
              <div>
                <p className="flex items-center gap-2 text-ok">
                  <CheckCircle2 className="size-5" /> <span className="text-sm font-semibold">Treino de hoje concluído</span>
                </p>
                <p className="num mt-2 text-3xl font-bold uppercase leading-none">{doneSession.planName}</p>
                <p className="mt-2 text-sm text-muted">
                  {doneSession.summary.completedSets} séries · {doneSession.summary.exercises} exercícios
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
                  <BedDouble className="size-4" /> {day.restDay ? "Dia de descanso planejado" : "Sem academia hoje"}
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
                  <p className="mt-2 text-sm text-muted">Nenhum dia de academia definido. Ajuste em Agenda › Rotina.</p>
                )}
                <div className="mt-4 flex flex-wrap gap-2">
                  <LinkButton href="/recuperacao/mobilidade" variant="secondary" size="sm">
                    Rotina de mobilidade
                  </LinkButton>
                  <StartWorkoutButton label="Treino livre" variant="ghost" size="sm" />
                </div>
              </div>
            )}
          </CardBody>
        </Card>

        {/* Próxima refeição */}
        <Card className="lg:col-span-6">
          <CardHeader
            label={upcoming ? "Próxima refeição" : "Amanhã cedo"}
            icon={<ChefHat className="size-3.5" />}
            href="/nutricao"
            hrefLabel="Nutrição"
          />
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
              <Link href={`/nutricao/receitas/${suggestion.recipe.id}`} className="mt-3 block rounded-2xl border border-line bg-surface-2 p-4 transition-colors hover:border-line-strong">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-accent-bright">Sugestão</p>
                <p className="mt-1 text-[15px] font-semibold text-fg">{suggestion.recipe.title}</p>
                <p className="mt-1 text-xs text-muted">
                  {suggestion.recipe.prepMinutes} min ·{" "}
                  {suggestion.missing.length === 0
                    ? "você tem tudo em casa"
                    : `falta${suggestion.missing.length > 1 ? "m" : ""}: ${suggestion.missing.slice(0, 3).map((m) => m.name.toLowerCase()).join(", ")}`}
                </p>
              </Link>
            ) : (
              <p className="mt-3 text-sm text-muted">Cadastre os alimentos da sua geladeira para receber sugestões.</p>
            )}
            <div className="mt-4 flex flex-wrap gap-2">
              <LinkButton href="/nutricao/geladeira" variant="secondary" size="sm">
                O que tenho em casa
              </LinkButton>
              <LinkButton href={`/assistente?q=${encodeURIComponent("O que posso comer agora?")}`} variant="ghost" size="sm">
                <Sparkles className="size-3.5" /> Perguntar ao assistente
              </LinkButton>
            </div>
          </CardBody>
        </Card>

        {/* Agenda do dia */}
        <Card className="lg:col-span-7">
          <CardHeader label="Agenda de hoje" href={`/agenda?d=${today}`} hrefLabel="Agenda" />
          <CardBody className="pt-2">
            <AgendaTimeline items={remainingItems.slice(0, 8)} nowTime={now.time} compact emptyText="Nada mais para hoje. Bom descanso!" />
            {remainingItems.length > 8 && (
              <Link href={`/agenda?d=${today}`} className="mt-2 block text-center text-xs font-semibold text-accent-bright">
                +{remainingItems.length - 8} itens
              </Link>
            )}
          </CardBody>
        </Card>

        {/* Tarefas */}
        <Card className="lg:col-span-5">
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
            {focusTasks.length > visibleTasks.length && (
              <p className="mt-2 text-xs text-dim">+{focusTasks.length - visibleTasks.length} tarefas pendentes</p>
            )}
            <LinkButton href="/agenda/tarefas?nova=1" variant="ghost" size="sm" className="mt-2 -ml-2">
              <Plus className="size-4" /> Nova tarefa
            </LinkButton>
          </CardBody>
        </Card>

        {/* Hábitos */}
        <Card className="lg:col-span-7">
          <CardHeader label="Hábitos da semana" href="/agenda/rotina" hrefLabel="Gerenciar" />
          <CardBody className="pt-1">
            {habitList.length === 0 ? (
              <EmptyState
                compact
                title="Nenhum hábito ainda"
                description="Crie hábitos como mobilidade diária ou visualização dos saltos."
                action={
                  <LinkButton href="/agenda/rotina" variant="soft" size="sm">
                    Criar hábito
                  </LinkButton>
                }
              />
            ) : (
              <HabitTracker habits={habitList.map((h) => ({ id: h.id, name: h.name, targetDays: h.targetDays, doneDates: h.doneDates }))} days={weekDays} today={today} />
            )}
          </CardBody>
        </Card>

        {/* Hidratação */}
        <Card className="lg:col-span-5">
          <CardHeader label="Hidratação" href="/recuperacao" hrefLabel="Detalhes" />
          <CardBody>
            <WaterTracker total={water} goal={profile.hydrationGoalMl} />
          </CardBody>
        </Card>

        {/* Resumo semanal */}
        <Card className="lg:col-span-12">
          <CardHeader label="Resumo da semana" title={`Segunda a ${weekdayLong(weekdayOf(today))}`} href="/evolucao/relatorio" hrefLabel="Relatório" />
          <CardBody>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
              <StatTile
                label="Treinos"
                value={week.sessionsDone}
                unit={`de ${week.sessionsPlanned}`}
                delta={week.sessionsDone + prevWeek.sessionsDone > 0 ? { value: week.sessionsDone - prevWeek.sessionsDone, label: vsLabel } : null}
              />
              <StatTile
                label="Sono médio"
                value={sleepLabel(week.sleepAvgMin)}
                delta={week.sleepAvgMin !== null && prevWeek.sleepAvgMin !== null ? { value: Math.round(week.sleepAvgMin - prevWeek.sleepAvgMin), label: vsLabel, format: (v) => `${Math.round(v)} min` } : null}
                hint={week.nightsLogged === 0 ? "Sem registros de sono" : `${week.nightsInRange} de ${week.nightsLogged} noites entre 8 e 10 h`}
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
                label="Hábitos"
                value={habitPct === null ? "—" : habitPct}
                unit={habitPct === null ? undefined : "%"}
                delta={habitPct !== null && prevHabitPct !== null && habitPct + prevHabitPct > 0 ? { value: habitPct - prevHabitPct, label: vsLabel, format: (v) => `${v} p.p.` } : null}
                hint={week.habitsTarget > 0 ? `${week.habitsDone} de ${week.habitsTarget} marcações` : "Sem hábitos ativos"}
              />
              <StatTile
                label="Prontidão média"
                value={week.readinessAvg === null ? "—" : Math.round(week.readinessAvg)}
                delta={(() => {
                  const d = delta(week.readinessAvg, prevWeek.readinessAvg);
                  return d === null ? null : { value: Math.round(d), label: vsLabel };
                })()}
                hint={week.checkins > 0 ? `${week.checkins} check-ins` : "Sem check-ins"}
              />
              <StatTile
                label="Tarefas concluídas"
                value={week.tasksCompleted}
                delta={week.tasksCompleted + prevWeek.tasksCompleted > 0 ? { value: week.tasksCompleted - prevWeek.tasksCompleted, label: vsLabel } : null}
              />
            </div>
            <p className="mt-4 text-[11px] text-dim">Comparação com o mesmo período da semana passada. Valores calculados apenas com os seus registros.</p>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
