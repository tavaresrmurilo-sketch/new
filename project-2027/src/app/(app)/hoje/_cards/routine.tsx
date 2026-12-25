import { BedDouble, Briefcase, CheckSquare, HeartPulse, ListChecks, Moon, Sunrise, Users, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { CheckinForm } from "@/components/features/checkin-form";
import { ReadinessRing } from "@/components/features/readiness-view";
import { SleepForm } from "@/components/features/sleep-form";
import { TaskCheckbox } from "@/components/features/task-item";
import { LinkButton } from "@/components/ui/button";
import { SheetButton } from "@/components/ui/sheet";
import { AppleIcon, BookIcon, CalendarIcon, DumbbellIcon } from "@/components/ui/symbols";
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
import { buildRoutine, type MealView } from "@/lib/routine";
import { TaskForm } from "../../agenda/_components/task-form";
import { HomeTitle } from "../_components/home-title";
import { RoutineCard } from "../_components/routine-card";
import { DoneButton, RoutineCheck } from "../_components/routine-check";
import { RoutineList } from "../_components/routine-list";
import { BodyActions, BodyLine, BodyLinks, BodyNote, BodyTitle, facts } from "./body";
import { MealBody, type MealSuggestion } from "./meals";
import { workoutCard } from "./workout";

const SLEEP_QUALITY = ["", "muito ruim", "ruim", "regular", "boa", "excelente"];

/** 440 → "7h20". */
export function sleepLabel(min: number | null): string {
  if (min === null) return "—";
  return `${Math.floor(min / 60)}h${String(Math.round(min % 60)).padStart(2, "0")}`;
}

/** A que parte da tela cada item pertence: esconder a parte tira os itens dela da rotina. */
const CARD_OF: Record<AgendaKind, DashboardCardId> = { refeicao: "refeicao", treino: "treino", sono: "sono", tarefa: "tarefas", evento: "agenda", google: "agenda", descanso: "agenda" };

type Tone = "azul" | "verde" | "marinho";
type Content = { icon: ReactNode; tone?: Tone; name: string; done?: boolean; body: ReactNode };

const Lucide = ({ icon: Icon }: { icon: LucideIcon }) => <Icon className="u-size-54" strokeWidth={2.1} />;
const dumbbell = <DumbbellIcon className="u-size-72" />;

/** Estudos, saúde, trabalho e família têm o seu ícone; os outros compromissos ficam com o calendário. */
function categoryIcon(category: string | null | undefined, fallback: ReactNode): Pick<Content, "icon" | "tone"> {
  if (category === "estudos") return { icon: <BookIcon className="u-size-60" /> };
  if (category === "treino") return { icon: dumbbell };
  if (category === "saude") return { icon: <Lucide icon={HeartPulse} /> };
  if (category === "trabalho") return { icon: <Lucide icon={Briefcase} /> };
  if (category === "familia") return { icon: <Lucide icon={Users} /> };
  if (category === "alimentacao") return { icon: <AppleIcon className="u-size-60" />, tone: "verde" };
  return { icon: fallback, tone: "marinho" };
}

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

/**
 * Rotina do dia, por horário, e o que não tem hora marcada. `children` entra entre as duas partes (avisos e
 * primeiros passos).
 */
export function RoutineSection({ ctx, data, views, visible, children }: { ctx: AppContext; data: TodayData; views: MealView[]; visible: ReadonlySet<DashboardCardId>; children?: ReactNode }) {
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
  const nextMealKey = routine.timed.find((i) => i.kind === "refeicao" && i.main)?.key;
  const workout = visible.has("treino") ? workoutCard(ctx, data) : null;

  function content(item: AgendaItem): Content {
    switch (item.kind) {
      case "refeicao": {
        const view = views.find((v) => item.key.endsWith(`:${v.slot}`))!;
        return { icon: <AppleIcon className="u-size-60" />, tone: "verde", name: item.title, done: view.done, body: <MealBody view={view} suggestion={picks.get(view.slot)} today={today} isNext={item.key === nextMealKey} /> };
      }
      case "treino":
        return { icon: dumbbell, ...workout! };
      case "sono":
        return item.key.startsWith("wake:") ? wakeContent() : bedContent();
      case "tarefa": {
        const task = (data.openTasks ?? []).find((t) => t.id === item.sourceId);
        return {
          ...categoryIcon(item.category, <Lucide icon={CheckSquare} />),
          name: item.title,
          body: (
            <>
              <BodyTitle>Tarefa de hoje</BodyTitle>
              <BodyLine>{facts(labelOf(TASK_CATEGORIES, item.category), task && task.repeat !== "none" && `repete: ${labelOf(TASK_REPEAT, task.repeat).toLowerCase()}`, task?.priority === 1 && "prioridade alta")}</BodyLine>
              {task?.notes && <BodyNote>{task.notes}</BodyNote>}
              <BodyActions>
                {item.sourceId && <DoneButton target={{ kind: "tarefa", id: item.sourceId }} title={item.title} done={false} label="Concluir" />}
                <LinkButton href="/agenda/tarefas" variant="link" size="card-link">
                  Abrir tarefas
                </LinkButton>
              </BodyActions>
            </>
          ),
        };
      }
      case "descanso":
        return {
          icon: <Lucide icon={BedDouble} />,
          name: item.title,
          body: (
            <>
              <BodyTitle>Dia reservado para recuperar</BodyTitle>
              <BodyLine>{item.meta || "Uma mobilidade leve ajuda, se quiser."}</BodyLine>
              <BodyActions>
                <LinkButton href="/recuperacao" variant="link" size="card-link">
                  Abrir recuperação
                </LinkButton>
              </BodyActions>
            </>
          ),
        };
      default:
        return {
          ...categoryIcon(item.category, <CalendarIcon className="u-size-60" />),
          name: item.title,
          body: (
            <>
              <BodyTitle>{item.start ? (item.end ? `${item.start} às ${item.end}` : `Às ${item.start}`) : "O dia todo"}</BodyTitle>
              <BodyLine>{facts(item.kind === "google" ? "Google Agenda" : labelOf(EVENT_CATEGORIES, item.category), item.location, item.recurring && "repete")}</BodyLine>
              {item.meta && <BodyNote>{item.meta}</BodyNote>}
              <BodyActions>
                <LinkButton href={`/agenda?d=${today}`} variant="link" size="card-link">
                  Abrir na agenda
                </LinkButton>
              </BodyActions>
            </>
          ),
        };
    }
  }

  const night = data.lastNight;
  const inRange = night && night.durationMin >= sleep.min * 60 && night.durationMin <= sleep.max * 60;
  const nightLine = night
    ? facts(night.quality ? `noite ${SLEEP_QUALITY[night.quality]}` : null, inRange ? `dentro da faixa de ${sleep.min} a ${sleep.max} h` : `a faixa recomendada é de ${sleep.min} a ${sleep.max} h`)
    : "O sono da noite ainda não foi registrado";
  const sleepForm = (
    <SheetButton title="Como foi sua noite?" label={night ? "Editar sono" : "Registrar sono"} variant={night ? "soft" : "primary"} size="card">
      <SleepForm
        date={today}
        maxDate={today}
        defaults={night ? { bedtime: night.bedtime, wakeTime: night.wakeTime, quality: night.quality ?? undefined, notes: night.notes } : { bedtime: profile.sleepTime, wakeTime: profile.wakeTime }}
      />
    </SheetButton>
  );

  function wakeContent(): Content {
    return {
      icon: <Lucide icon={Sunrise} />,
      name: "Acordar",
      done: Boolean(night),
      body: (
        <>
          <BodyTitle>{night ? `${sleepLabel(night.durationMin)} de sono` : "Como foi a sua noite?"}</BodyTitle>
          <BodyLine>{nightLine}</BodyLine>
          <BodyActions>
            {sleepForm}
            <LinkButton href="/recuperacao" variant="link" size="card-link">
              Abrir recuperação
            </LinkButton>
          </BodyActions>
        </>
      ),
    };
  }

  function bedContent(): Content {
    const minutes = sleepDurationMinutes(profile.sleepTime, profile.wakeTime);
    return {
      icon: <Lucide icon={Moon} />,
      name: "Hora de dormir",
      body: (
        <>
          <BodyTitle>{formatDuration(minutes)} até acordar</BodyTitle>
          <BodyLine>{facts(`acordar às ${profile.wakeTime}`, `faixa para a sua idade: ${sleep.min} a ${sleep.max} h`)}</BodyLine>
          <BodyActions>
            <LinkButton href="/recuperacao/sono" variant="link" size="card-link">
              Histórico de sono
            </LinkButton>
            <LinkButton href="/agenda/rotina" variant="link" size="card-link">
              Ajustar horários
            </LinkButton>
          </BodyActions>
        </>
      ),
    };
  }

  /** Sono da noite e disposição para o dia: sem hora marcada, porque dá para registrar a qualquer momento. */
  function sleepContent(): Content & { lead?: string } {
    const readiness = data.readinessData?.readiness;
    const hasCheckin = data.readinessData?.hasCheckin ?? false;
    return {
      icon: <Lucide icon={Moon} />,
      lead: night ? sleepLabel(night.durationMin) : undefined,
      name: night ? "Sono e disposição" : "Como foi a sua noite?",
      done: Boolean(night) && hasCheckin,
      body: (
        <>
          <BodyTitle>{night ? `${sleepLabel(night.durationMin)} de sono` : "Sono e disposição"}</BodyTitle>
          <BodyLine>{nightLine}</BodyLine>
          {readiness && (hasCheckin || readiness.score !== null) ? (
            <div className="u-mt-28 u-px-4 flex items-center gap-4">
              <ReadinessRing readiness={readiness} size={100} />
              <p className="num u-text-38 min-w-0 flex-1 leading-snug text-fg">{readiness.recommendations[0] ?? "Faça o check-in para completar a análise."}</p>
            </div>
          ) : (
            <BodyNote>Um check-in de 20 segundos e o sono da noite mostram se é dia de puxar mais ou de pegar leve.</BodyNote>
          )}
          <BodyActions>
            {sleepForm}
            <SheetButton title="Check-in de hoje" label={hasCheckin ? "Atualizar check-in" : "Fazer check-in"} variant="link" size="card-link">
              <CheckinForm />
            </SheetButton>
          </BodyActions>
          <BodyLinks>
            <LinkButton href="/recuperacao" variant="link" size="card-link">
              Abrir recuperação
            </LinkButton>
          </BodyLinks>
        </>
      ),
    };
  }

  const card = ({ body, ...rest }: Content & { lead?: ReactNode; defaultOpen?: boolean }) => <RoutineCard {...rest}>{body}</RoutineCard>;

  // Dia de descanso: o cartão do treino já diz isso (e qual é o próximo treino).
  const workoutAnytime = workout !== null && !day.gymDay;
  const anytime: Array<{ key: string; id: DashboardCardId; node: ReactNode }> = routine.allDay
    .filter((i) => i.kind !== "descanso" || !workoutAnytime)
    .map((item) => ({ key: item.key, id: CARD_OF[item.kind], node: card({ ...content(item), lead: "Hoje" }) }));
  if (workoutAnytime) anytime.push({ key: "treino", id: "treino", node: card({ icon: workout.rest && day.restDay ? <Lucide icon={BedDouble} /> : dumbbell, ...workout }) });
  if (visible.has("sono")) anytime.push({ key: "sono", id: "sono", node: card(sleepContent()) });
  if (visible.has("habitos")) anytime.push({ key: "habitos", id: "habitos", node: <HabitsCard ctx={ctx} data={data} /> });
  if (visible.has("tarefas")) anytime.push({ key: "tarefas", id: "tarefas", node: <TasksCard ctx={ctx} data={data} /> });

  return (
    <>
      {routine.timed.length > 0 && (
        <section aria-labelledby="rotina-titulo" data-testid="rotina">
          <HomeTitle id="rotina-titulo" className="u-mb-36">
            Minha rotina
          </HomeTitle>
          <RoutineList
            items={routine.timed.map((item) => ({ key: item.key, card: CARD_OF[item.kind], main: item.main, node: card({ ...content(item), lead: item.start, defaultOpen: item.key === routine.focus?.key }) }))}
          />
        </section>
      )}
      {children}
      {anytime.length > 0 && (
        <section aria-labelledby="qualquer-hora-titulo" data-testid="qualquer-hora">
          <HomeTitle id="qualquer-hora-titulo" className="u-mb-36">
            A qualquer hora
          </HomeTitle>
          <ul className="u-gap-21 flex flex-col">
            {anytime.map(({ key, id, node }) => (
              <li key={key} data-card={id}>
                {node}
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function HabitsCard({ ctx, data }: { ctx: AppContext; data: TodayData }) {
  const { today } = ctx;
  const all = data.habitList ?? [];
  const habits = all.filter((h) => h.targetDays.includes(weekdayOf(today)));
  const done = habits.filter((h) => h.doneDates.includes(today)).length;
  return (
    <RoutineCard
      anchor="habitos"
      icon={<Lucide icon={ListChecks} />}
      lead={habits.length > 0 ? `${done} de ${habits.length}` : undefined}
      name={all.length === 0 ? "Criar um hábito" : habits.length === 0 ? "Nenhum hábito para hoje" : "Hábitos"}
      done={habits.length > 0 && done === habits.length}
    >
      {habits.length > 0 ? (
        <ul className="u-gap-6 -ml-1.5 flex flex-col">
          {habits.map((h) => (
            <li key={h.id} className="flex items-center gap-1.5">
              <RoutineCheck target={{ kind: "habito", id: h.id, date: today }} title={h.name} done={h.doneDates.includes(today)} />
              <span className="num u-text-42 min-w-0 flex-1 break-words leading-snug text-fg">{h.name}</span>
            </li>
          ))}
        </ul>
      ) : (
        <>
          <BodyTitle>Hábitos simples, todo dia</BodyTitle>
          <BodyLine>Beber água ao acordar, ler 10 páginas ou alongar antes de dormir.</BodyLine>
        </>
      )}
      <BodyActions className={habits.length > 0 ? "u-mt-20" : undefined}>
        {all.length === 0 && (
          <LinkButton href="/agenda/rotina" size="card">
            Criar hábito
          </LinkButton>
        )}
        {all.length > 0 && (
          <LinkButton href="/agenda/rotina" variant="link" size="card-link" className="u-ml-4">
            Ver a semana e gerenciar
          </LinkButton>
        )}
      </BodyActions>
    </RoutineCard>
  );
}

function TasksCard({ ctx, data }: { ctx: AppContext; data: TodayData }) {
  const { today } = ctx;
  // As de hoje com hora marcada já estão na rotina, por horário.
  const tasks = (data.openTasks ?? [])
    .filter((t) => !t.dueDate || t.dueDate < today || (t.dueDate === today && !t.dueTime))
    .sort((a, b) => {
      const rank = (t: typeof a) => (t.dueDate && t.dueDate < today ? 0 : t.dueDate === today ? 1 : 2);
      return rank(a) - rank(b) || a.priority - b.priority;
    });
  const late = tasks.filter((t) => t.dueDate && t.dueDate < today).length;
  const shown = tasks.slice(0, 5);
  return (
    <RoutineCard icon={<Lucide icon={CheckSquare} />} lead={tasks.length > 0 ? tasks.length : undefined} name={tasks.length === 0 ? "Tarefas em dia" : late > 0 ? `Tarefas (${plural(late, "atrasada", "atrasadas")})` : "Tarefas sem horário"}>
      {shown.length === 0 ? (
        <>
          <BodyTitle>Tudo em dia</BodyTitle>
          <BodyLine>Nenhuma tarefa pendente sem horário.</BodyLine>
        </>
      ) : (
        <div className="divide-y divide-line">
          {shown.map((t) => (
            <TaskCheckbox key={t.id} today={today} task={{ id: t.id, title: t.title, dueDate: t.dueDate, dueTime: t.dueTime, priority: t.priority, category: t.category, repeat: t.repeat, completed: false, createdBy: t.createdBy }} />
          ))}
        </div>
      )}
      <BodyActions>
        <SheetButton title="Nova tarefa" label="Nova tarefa" size="card">
          <TaskForm defaults={{ dueDate: today }} />
        </SheetButton>
        <LinkButton href="/agenda/tarefas" variant="link" size="card-link">
          {tasks.length > shown.length ? `Ver as ${tasks.length}` : "Todas as tarefas"}
        </LinkButton>
      </BodyActions>
    </RoutineCard>
  );
}
