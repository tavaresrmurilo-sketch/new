import { Apple, BedDouble, CalendarDays, CheckSquare, Clock, Coffee, Dumbbell, ListChecks, ListPlus, MapPin, Milk, Moon, Plus, Repeat, Salad, Soup, Sunrise, UtensilsCrossed, type LucideIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { CheckinForm } from "@/components/features/checkin-form";
import { ReadinessRing } from "@/components/features/readiness-view";
import { SleepForm } from "@/components/features/sleep-form";
import { TaskCheckbox } from "@/components/features/task-item";
import { LinkButton } from "@/components/ui/button";
import { SheetButton } from "@/components/ui/sheet";
import type { AppContext } from "@/lib/context";
import type { DashboardCardId } from "@/lib/dashboard";
import type { AgendaItem, AgendaKind } from "@/lib/data/agenda";
import { suggestForSlot } from "@/lib/data/nutrition";
import type { TodayData } from "@/lib/data/today";
import { formatDuration, sleepDurationMinutes, weekdayOf } from "@/lib/dates";
import type { MealSlot } from "@/lib/db/schema";
import { EVENT_CATEGORIES, labelOf, TASK_CATEGORIES, TASK_REPEAT } from "@/lib/labels";
import { SLOT_LABEL } from "@/lib/nutrition/slots";
import { WeekVariety } from "@/lib/nutrition/variety";
import { plural } from "@/lib/plural";
import { buildRoutine, type MealView, type RoutineItem } from "@/lib/routine";
import { TaskForm } from "../../agenda/_components/task-form";
import { RoutineCard } from "../_components/routine-card";
import { RoutineCheck } from "../_components/routine-check";
import { mealAction, MealBody, mealSummary, type MealSuggestion } from "./meals";
import { workoutCard } from "./workout";

const SLEEP_QUALITY = ["", "muito ruim", "ruim", "regular", "boa", "excelente"];

/** 440 → "7h20". */
export function sleepLabel(min: number | null): string {
  if (min === null) return "—";
  return `${Math.floor(min / 60)}h${String(Math.round(min % 60)).padStart(2, "0")}`;
}

/** A que parte da tela cada item pertence: esconder a parte tira os itens dela da rotina. */
const CARD_OF: Record<AgendaKind, DashboardCardId> = { refeicao: "refeicao", treino: "treino", sono: "sono", tarefa: "tarefas", evento: "agenda", google: "agenda", descanso: "agenda" };

const MEAL_ICON: Record<MealSlot, LucideIcon> = { cafe_da_manha: Coffee, lanche_manha: Apple, almoco: UtensilsCrossed, lanche_tarde: Apple, pre_treino: Apple, pos_treino: Salad, jantar: Soup, ceia: Milk };

type Content = { icon: ReactNode; title: string; summary?: ReactNode; done?: boolean; action?: ReactNode; body: ReactNode };

/** Sugestão de receita para as refeições que ainda vêm e estão vazias, sem repetir no mesmo dia. */
function suggestions(kit: TodayData["kit"], views: MealView[], nowMinutes: number, today: string): Map<MealSlot, MealSuggestion> {
  const picks = new Map<MealSlot, MealSuggestion>();
  if (!kit) return picks;
  const variety = new WeekVariety();
  for (const meal of views.flatMap((v) => v.meals)) {
    const recipe = meal.recipeId ? kit.recipeLikes.find((r) => r.id === meal.recipeId) : undefined;
    if (recipe) variety.add(recipe, today);
  }
  for (const view of views) {
    if (view.meals.length > 0 || view.entries.length > 0 || view.minutes + 45 < nowMinutes) continue;
    const pick = variety.pick(suggestForSlot(kit, view.slot, { limit: 20 }), today);
    if (!pick) continue;
    picks.set(view.slot, pick);
    variety.add(pick.recipe, today);
  }
  return picks;
}

/** Rotina do dia, do acordar ao dormir, e o que não tem hora marcada. */
export function RoutineSection({ ctx, data, views, visible }: { ctx: AppContext; data: TodayData; views: MealView[]; visible: ReadonlySet<DashboardCardId> }) {
  const { profile, today, now, sleep } = ctx;
  const { day } = data;
  const show = (kind: AgendaKind) => visible.has(CARD_OF[kind]);
  const items: AgendaItem[] = [
    ...day.items.filter((i) => i.kind !== "refeicao" && show(i.kind)),
    ...(show("refeicao")
      ? views.map((v): AgendaItem => ({ key: `meal:${today}:${v.slot}`, kind: "refeicao", title: SLOT_LABEL[v.slot], date: today, start: v.time, end: null, allDay: false, category: "refeicao", done: v.done }))
      : []),
  ].map((i) => (i.key.startsWith("wake:") ? { ...i, done: Boolean(data.lastNight) } : i));
  const routine = buildRoutine(items, now.minutes, profile.wakeTime);
  const picks = visible.has("refeicao") ? suggestions(data.kit, views, now.minutes, today) : new Map<MealSlot, MealSuggestion>();
  const nextMealKey = routine.timed.find((i) => i.kind === "refeicao" && !i.done && i.moment !== "antes")?.key;

  function content(item: AgendaItem & Partial<Pick<RoutineItem, "moment">>, dense = false): Content {
    switch (item.kind) {
      case "refeicao": {
        const view = views.find((v) => item.key.endsWith(`:${v.slot}`))!;
        const Icon = MEAL_ICON[view.slot];
        const suggestion = picks.get(view.slot);
        return {
          icon: <Icon />,
          title: item.title,
          summary: mealSummary(view, suggestion),
          done: view.done,
          action: mealAction({ view, today, dense }),
          body: <MealBody view={view} suggestion={suggestion} today={today} isNext={item.key === nextMealKey} />,
        };
      }
      case "treino": {
        const card = workoutCard(ctx, data);
        return { icon: <Dumbbell />, ...card };
      }
      case "sono":
        return item.key.startsWith("wake:") ? wakeContent() : bedContent();
      case "tarefa": {
        const task = (data.openTasks ?? []).find((t) => t.id === item.sourceId);
        const facts = [labelOf(TASK_CATEGORIES, item.category), task && task.repeat !== "none" ? `repete: ${labelOf(TASK_REPEAT, task.repeat).toLowerCase()}` : null, task?.priority === 1 ? "prioridade alta" : null];
        return {
          icon: <CheckSquare />,
          title: item.title,
          summary: ["Tarefa", ...facts.slice(2)].filter(Boolean).join(" · "),
          action: item.sourceId ? <RoutineCheck target={{ kind: "tarefa", id: item.sourceId }} title={item.title} done={false} /> : null,
          body: (
            <div className="space-y-3">
              <p className="text-sm text-muted">{facts.filter(Boolean).join(" · ")}</p>
              {task?.notes && <p className="whitespace-pre-line text-[15px] leading-relaxed text-fg">{task.notes}</p>}
              <LinkButton href="/agenda/tarefas" variant="secondary" size="sm">
                Abrir tarefas
              </LinkButton>
            </div>
          ),
        };
      }
      case "descanso":
        return {
          icon: <BedDouble />,
          title: item.title,
          summary: item.meta || "Descansar vale tanto quanto treinar",
          body: (
            <div className="space-y-3">
              <p className="text-sm leading-relaxed text-muted">{item.meta || "Dia reservado para recuperar. Uma mobilidade leve ajuda, se quiser."}</p>
              <LinkButton href="/recuperacao" variant="secondary" size="sm">
                Abrir recuperação
              </LinkButton>
            </div>
          ),
        };
      default:
        return {
          icon: <CalendarDays />,
          title: item.title,
          summary: [item.end ? `até ${item.end}` : null, item.location].filter(Boolean).join(" · ") || labelOf(EVENT_CATEGORIES, item.category),
          body: (
            <div className="space-y-2.5">
              {item.start && (
                <p className="flex items-center gap-2 text-[15px] text-fg">
                  <Clock className="size-4 shrink-0 text-dim" aria-hidden /> {item.end ? `${item.start} às ${item.end}` : item.start}
                </p>
              )}
              {item.location && (
                <p className="flex items-start gap-2 text-[15px] leading-snug text-fg">
                  <MapPin className="mt-0.5 size-4 shrink-0 text-dim" aria-hidden /> {item.location}
                </p>
              )}
              {item.recurring && (
                <p className="flex items-center gap-2 text-sm text-muted">
                  <Repeat className="size-4 shrink-0 text-dim" aria-hidden /> Repete
                </p>
              )}
              {item.meta && <p className="whitespace-pre-line text-[15px] leading-relaxed text-fg">{item.meta}</p>}
              <LinkButton href={`/agenda?d=${today}`} variant="secondary" size="sm">
                Abrir na agenda
              </LinkButton>
            </div>
          ),
        };
    }
  }

  function wakeContent(): Content {
    const night = data.lastNight;
    const readiness = data.readinessData?.readiness;
    const hasCheckin = data.readinessData?.hasCheckin ?? false;
    const inRange = night && night.durationMin >= sleep.min * 60 && night.durationMin <= sleep.max * 60;
    const form = (
      <SleepForm
        date={today}
        maxDate={today}
        defaults={night ? { bedtime: night.bedtime, wakeTime: night.wakeTime, quality: night.quality ?? undefined, notes: night.notes } : { bedtime: profile.sleepTime, wakeTime: profile.wakeTime }}
      />
    );
    const quality = night?.quality ? `, noite ${SLEEP_QUALITY[night.quality]}` : "";
    return {
      icon: <Sunrise />,
      title: "Acordar",
      summary: night ? `${sleepLabel(night.durationMin)} de sono${quality}` : "Como foi a sua noite?",
      done: Boolean(night),
      action: night ? null : (
        <SheetButton
          title="Como foi sua noite?"
          ariaLabel="Registrar o sono"
          icon={<Plus className="size-5" aria-hidden />}
          variant="ghost"
          size="icon"
          className="rounded-full border-2 border-dashed border-line-strong text-muted hover:border-leaf hover:text-ok"
        >
          {form}
        </SheetButton>
      ),
      body: (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm leading-relaxed text-muted">
              {night ? (
                <>
                  <span className="text-[15px] font-semibold text-fg">
                    {sleepLabel(night.durationMin)} de sono{quality}.
                  </span>{" "}
                  {inRange ? `Dentro da faixa de ${sleep.min} a ${sleep.max} h.` : `A faixa recomendada é de ${sleep.min} a ${sleep.max} h.`}
                </>
              ) : (
                "O sono da noite ainda não foi registrado."
              )}
            </p>
            <SheetButton title="Como foi sua noite?" label={night ? "Editar" : "Registrar"} variant={night ? "secondary" : "soft"} size="sm" className="shrink-0">
              {form}
            </SheetButton>
          </div>
          {readiness && (hasCheckin || readiness.score !== null) ? (
            <div className="flex items-center gap-4">
              <ReadinessRing readiness={readiness} size={100} />
              <div className="min-w-0 flex-1">
                <p className="text-sm leading-relaxed text-fg">{readiness.recommendations[0] ?? "Faça o check-in para completar a análise."}</p>
                <SheetButton title="Check-in de hoje" label={hasCheckin ? "Atualizar check-in" : "Fazer check-in"} variant="secondary" size="sm" className="mt-2.5">
                  <CheckinForm />
                </SheetButton>
              </div>
            </div>
          ) : (
            <div>
              <p className="text-[15px] font-semibold text-fg">Como você está hoje?</p>
              <p className="mt-1 text-sm leading-relaxed text-muted">Um check-in de 20 segundos e o sono da noite mostram se é dia de puxar mais ou de pegar leve.</p>
              <SheetButton title="Check-in de hoje" label="Fazer check-in" className="mt-3" size="sm">
                <CheckinForm />
              </SheetButton>
            </div>
          )}
          <LinkButton href="/recuperacao" variant="ghost" size="sm" className="-ml-2">
            Abrir recuperação
          </LinkButton>
        </div>
      ),
    };
  }

  function bedContent(): Content {
    const minutes = sleepDurationMinutes(profile.sleepTime, profile.wakeTime);
    return {
      icon: <Moon />,
      title: "Hora de dormir",
      summary: `${formatDuration(minutes)} até acordar, às ${profile.wakeTime}`,
      body: (
        <div className="space-y-3">
          <p className="text-sm leading-relaxed text-muted">
            Dormindo às {profile.sleepTime} e acordando às {profile.wakeTime}, são {formatDuration(minutes)} de sono. Para a sua idade, a faixa recomendada é de {sleep.min} a {sleep.max} h.
          </p>
          <div className="flex flex-wrap gap-2">
            <LinkButton href="/recuperacao/sono" variant="secondary" size="sm">
              Histórico de sono
            </LinkButton>
            <LinkButton href="/agenda/rotina" variant="ghost" size="sm">
              Ajustar horários
            </LinkButton>
          </div>
        </div>
      ),
    };
  }

  const focusTitle = !routine.focus ? "Nada mais marcado para hoje" : routine.focus.moment === "agora" ? `Agora: ${content(routine.focus).title}` : `A seguir: ${content(routine.focus).title}, ${routine.focus.start}`;
  const workoutAnytime = visible.has("treino") && !day.gymDay;
  // Dia de descanso: o cartão do treino já diz isso (e qual é o próximo treino).
  const anytime: ReactNode[] = routine.allDay.filter((i) => i.kind !== "descanso" || !workoutAnytime).map((item) => <Row key={item.key} content={content(item)} />);
  if (workoutAnytime)
    anytime.push(
      <div key="treino" data-card="treino">
        <Row content={{ icon: day.restDay ? <BedDouble /> : <Dumbbell />, ...workoutCard(ctx, data) }} />
      </div>,
    );
  if (visible.has("habitos")) anytime.push(<HabitsCard key="habitos" ctx={ctx} data={data} />);
  if (visible.has("tarefas")) anytime.push(<TasksCard key="tarefas" ctx={ctx} data={data} />);
  if (routine.timed.length === 0 && anytime.length === 0) return null;

  return (
    <section aria-labelledby="rotina-titulo" data-testid="rotina">
      <div className="mb-3 flex items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="label-caps">Sua rotina</p>
          <h2 id="rotina-titulo" className="title mt-0.5 text-[21px] leading-snug">
            {focusTitle}
          </h2>
        </div>
        <Link href={`/agenda?d=${today}`} className="-mr-1.5 inline-flex min-h-9 shrink-0 items-center rounded-xl px-2 text-[13px] font-semibold text-accent-bright hover:bg-accent-soft">
          Agenda
        </Link>
      </div>
      {routine.timed.length > 0 && (
        <ol className="space-y-2" aria-label="Rotina de hoje, por horário">
          {routine.timed.map((item, i) => {
            const dense = item.moment === "antes" && Boolean(item.done);
            return (
              <li key={item.key} data-card={CARD_OF[item.kind]}>
                {i === routine.started && i > 0 && <NowLine />}
                <div className="flex gap-2">
                  <span aria-hidden className={`num w-11 shrink-0 text-right text-[15px] font-bold leading-none ${dense ? "pt-3.5" : "pt-[21px]"} ${item.moment === "antes" ? "text-dim" : item.moment === "agora" ? "text-ok" : "text-fg"}`}>
                    {item.start}
                  </span>
                  <div className="min-w-0 flex-1">
                    <Row time={item.start} past={item.moment === "antes"} now={item.moment === "agora"} dense={dense} defaultOpen={item.key === routine.focus?.key} content={content(item, dense)} />
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      )}
      {anytime.length > 0 && (
        <>
          <h3 className="label-caps mb-2.5 mt-6">A qualquer hora</h3>
          <div className="space-y-2">{anytime}</div>
        </>
      )}
    </section>
  );
}

function Row({ content, ...props }: { content: Content; time?: string; past?: boolean; now?: boolean; dense?: boolean; defaultOpen?: boolean }) {
  const { body, ...rest } = content;
  return (
    <RoutineCard {...props} {...rest}>
      {body}
    </RoutineCard>
  );
}

/** Onde o relógio está: uma linha verde com um batimento. */
function NowLine() {
  return (
    <div className="mb-2 flex items-center gap-2">
      <span className="w-11 shrink-0 text-right text-[11px] font-bold leading-none text-ok">Agora</span>
      <svg viewBox="0 0 52 16" className="h-4 w-[52px] shrink-0" fill="none" stroke="var(--color-leaf)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M0 8h14l3-3 3 3 3 6 5-13 4 11 2-4h18" />
      </svg>
      <span className="-ml-2 h-0.5 flex-1 rounded-r-full bg-leaf" aria-hidden />
    </div>
  );
}

function HabitsCard({ ctx, data }: { ctx: AppContext; data: TodayData }) {
  const { today } = ctx;
  const all = data.habitList ?? [];
  const habits = all.filter((h) => h.targetDays.includes(weekdayOf(today)));
  const done = habits.filter((h) => h.doneDates.includes(today)).length;
  const pending = habits.length - done;
  return (
    <div data-card="habitos">
      <RoutineCard
        anchor="habitos"
        icon={<ListChecks />}
        title="Hábitos"
        summary={all.length === 0 ? "Crie o primeiro" : habits.length === 0 ? "Nenhum para hoje" : pending === 0 ? "Todos feitos hoje" : `${done} de ${habits.length} feitos`}
        done={habits.length > 0 && pending === 0}
        defaultOpen={pending > 0}
      >
        {all.length === 0 ? (
          <div className="space-y-3">
            <p className="text-sm leading-relaxed text-muted">Crie hábitos simples, como beber água ao acordar, ler 10 páginas ou alongar antes de dormir.</p>
            <LinkButton href="/agenda/rotina" variant="soft" size="sm">
              Criar hábito
            </LinkButton>
          </div>
        ) : (
          <div className="space-y-3">
            {habits.length > 0 && (
              <ul className="space-y-1.5">
                {habits.map((h) => {
                  const checked = h.doneDates.includes(today);
                  return (
                    <li key={h.id} className="flex items-center gap-3">
                      <RoutineCheck target={{ kind: "habito", id: h.id, date: today }} title={h.name} done={checked} />
                      <span className={checked ? "min-w-0 flex-1 text-[15px] leading-snug text-muted" : "min-w-0 flex-1 text-[15px] leading-snug text-fg"}>{h.name}</span>
                    </li>
                  );
                })}
              </ul>
            )}
            <LinkButton href="/agenda/rotina" variant="ghost" size="sm" className="-ml-2">
              Ver a semana e gerenciar
            </LinkButton>
          </div>
        )}
      </RoutineCard>
    </div>
  );
}

function TasksCard({ ctx, data }: { ctx: AppContext; data: TodayData }) {
  const { today } = ctx;
  // As de hoje com hora marcada já estão na linha do tempo.
  const tasks = (data.openTasks ?? [])
    .filter((t) => !t.dueDate || t.dueDate < today || (t.dueDate === today && !t.dueTime))
    .sort((a, b) => {
      const rank = (t: typeof a) => (t.dueDate && t.dueDate < today ? 0 : t.dueDate === today ? 1 : 2);
      return rank(a) - rank(b) || a.priority - b.priority;
    });
  const late = tasks.filter((t) => t.dueDate && t.dueDate < today).length;
  const shown = tasks.slice(0, 5);
  return (
    <div data-card="tarefas">
      <RoutineCard
        icon={<CheckSquare />}
        title="Tarefas sem horário"
        summary={tasks.length === 0 ? "Tudo em dia" : [plural(tasks.length, "pendente", "pendentes"), late > 0 ? plural(late, "atrasada", "atrasadas") : null].filter(Boolean).join(" · ")}
        defaultOpen={tasks.some((t) => t.dueDate)}
        action={
          <SheetButton title="Nova tarefa" ariaLabel="Nova tarefa" icon={<ListPlus className="size-5" aria-hidden />} variant="ghost" size="icon" className="rounded-full">
            <TaskForm defaults={{ dueDate: today }} />
          </SheetButton>
        }
      >
        {shown.length === 0 ? (
          <p className="text-sm leading-relaxed text-muted">Nenhuma tarefa pendente sem horário.</p>
        ) : (
          <div className="divide-y divide-line">
            {shown.map((t) => (
              <TaskCheckbox key={t.id} today={today} task={{ id: t.id, title: t.title, dueDate: t.dueDate, dueTime: t.dueTime, priority: t.priority, category: t.category, repeat: t.repeat, completed: false, createdBy: t.createdBy }} />
            ))}
          </div>
        )}
        <LinkButton href="/agenda/tarefas" variant="ghost" size="sm" className="-ml-2 mt-2">
          {tasks.length > shown.length ? `Ver as ${tasks.length}` : "Todas as tarefas"}
        </LinkButton>
      </RoutineCard>
    </div>
  );
}
