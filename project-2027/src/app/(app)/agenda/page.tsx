import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { AgendaTimeline } from "@/components/features/agenda-timeline";
import { TaskCheckbox } from "@/components/features/task-item";
import { Card, CardBody } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { SheetButton } from "@/components/ui/sheet";
import { cn } from "@/lib/cn";
import { getContext } from "@/lib/context";
import { getAgendaRange, getEventsBetween, hasGoogleConnected } from "@/lib/data/agenda";
import { addMonths, capitalize, formatDateLong, formatMonthYear, isValidDate, monthGrid, parseDate, startOfMonth } from "@/lib/dates";
import { categoryColor } from "@/lib/labels";
import { AgendaNav } from "./_components/agenda-nav";
import { EventForm, type EventDefaults } from "./_components/event-form";

export const metadata: Metadata = { title: "Agenda" };

const WEEK_HEADER = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];

export default async function AgendaPage({ searchParams }: PageProps<"/agenda">) {
  const { user, profile, today, now } = await getContext();
  const params = await searchParams;
  const selected = typeof params.d === "string" && isValidDate(params.d) ? params.d : today;
  const anchor = typeof params.m === "string" && isValidDate(params.m) ? startOfMonth(params.m) : startOfMonth(selected);
  const grid = monthGrid(anchor);
  const googleConnected = await hasGoogleConnected(user.id);

  const [range, eventRows] = await Promise.all([
    getAgendaRange(user.id, profile, grid[0], grid[41], { includeMeals: true, includeRoutine: true, includeGoogle: googleConnected }),
    getEventsBetween(user.id, grid[0], grid[41]),
  ]);
  const day = range.get(selected) ?? (await getAgendaRange(user.id, profile, selected, selected, { includeGoogle: googleConnected })).get(selected)!;

  const eventDefaults: Record<string, EventDefaults> = Object.fromEntries(
    eventRows.map((e) => [
      e.id,
      {
        id: e.id,
        title: e.title,
        category: e.category,
        date: e.date,
        startTime: e.startTime,
        endTime: e.endTime,
        allDay: e.allDay,
        location: e.location,
        notes: e.notes,
        recurrence: e.recurrence,
        recurrenceDays: e.recurrenceDays,
        recurrenceUntil: e.recurrenceUntil,
        reminderMinutes: e.reminderMinutes,
        syncGoogle: e.syncGoogle,
      } satisfies EventDefaults,
    ]),
  );

  const currentMonth = parseDate(anchor).m;
  const prevMonth = addMonths(anchor, -1);
  const nextMonth = addMonths(anchor, 1);

  return (
    <div>
      <PageHeader
        eyebrow="Organização"
        title="Agenda"
        subtitle="Compromissos, treinos, refeições e tarefas em um só calendário."
        actions={
          <SheetButton title="Novo compromisso" label="Novo" icon={<Plus className="size-4" />} size="md">
            <EventForm defaults={{ date: selected, category: "pessoal" }} googleConnected={googleConnected} />
          </SheetButton>
        }
      />
      <AgendaNav />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <Card>
          <CardBody className="pt-5">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="title text-[23px]">{formatMonthYear(anchor)}</h2>
              <div className="flex items-center gap-1">
                <Link href={`/agenda?m=${prevMonth}&d=${selected}`} prefetch={false} scroll={false} className="flex size-9 items-center justify-center rounded-xl text-muted hover:bg-surface-2 hover:text-fg" aria-label="Mês anterior">
                  <ChevronLeft className="size-5" />
                </Link>
                <Link href={`/agenda?d=${today}`} scroll={false} className="flex min-h-9 items-center rounded-xl px-3 text-xs font-semibold text-muted hover:bg-surface-2 hover:text-fg">
                  Hoje
                </Link>
                <Link href={`/agenda?m=${nextMonth}&d=${selected}`} prefetch={false} scroll={false} className="flex size-9 items-center justify-center rounded-xl text-muted hover:bg-surface-2 hover:text-fg" aria-label="Próximo mês">
                  <ChevronRight className="size-5" />
                </Link>
              </div>
            </div>
            <div className="grid grid-cols-7 gap-1 text-center">
              {WEEK_HEADER.map((w) => (
                <span key={w} className="pb-2 text-[11px] font-semibold uppercase tracking-wider text-dim">
                  {w}
                </span>
              ))}
              {grid.map((date) => {
                const info = range.get(date);
                const inMonth = parseDate(date).m === currentMonth;
                const markers = (info?.items ?? []).filter((i) => i.kind === "evento" || i.kind === "google" || i.kind === "tarefa");
                const isSelected = date === selected;
                const isToday = date === today;
                return (
                  <Link
                    key={date}
                    href={`/agenda?m=${anchor}&d=${date}`}
                    prefetch={false}
                    scroll={false}
                    aria-label={formatDateLong(date)}
                    aria-current={isSelected ? "date" : undefined}
                    className={cn(
                      "relative flex aspect-square flex-col items-center justify-start rounded-2xl pt-1.5 transition-colors sm:pt-2",
                      isSelected ? "bg-accent text-white" : isToday ? "bg-accent-soft text-accent-bright" : inMonth ? "hover:bg-surface-2" : "text-dim hover:bg-surface-2",
                    )}
                  >
                    <span className={cn("num text-[17px] leading-none tabular-nums", inMonth && "font-semibold")}>{parseDate(date).d}</span>
                    <span className={cn("mt-1.5 flex h-1.5 items-center gap-0.5", !inMonth && !isSelected && "opacity-55")}>
                      {info?.gymDay && <span className={cn("h-1 w-2.5 rounded-full", isSelected ? "bg-white" : info.sessionDone ? "bg-ok" : "bg-accent")} />}
                      {markers.slice(0, 3).map((m) => (
                        <span key={m.key} className="size-1.5 rounded-full" style={{ background: isSelected ? "#fff" : m.kind === "google" ? "var(--color-silver)" : categoryColor(m.category) }} />
                      ))}
                    </span>
                  </Link>
                );
              })}
            </div>
            <ul className="mt-5 flex flex-wrap gap-x-4 gap-y-2 border-t border-line pt-4 text-[11px] text-muted">
              <li className="flex items-center gap-1.5"><span className="h-1 w-2.5 rounded-full bg-accent" /> Treino</li>
              <li className="flex items-center gap-1.5"><span className="h-1 w-2.5 rounded-full bg-ok" /> Treino feito</li>
              <li className="flex items-center gap-1.5"><span className="size-1.5 rounded-full bg-cyan" /> Estudos e trabalho</li>
              <li className="flex items-center gap-1.5"><span className="size-1.5 rounded-full bg-ok" /> Saúde</li>
              <li className="flex items-center gap-1.5"><span className="size-1.5 rounded-full bg-silver" /> Outros</li>
            </ul>
          </CardBody>
        </Card>

        <Card>
          <CardBody className="pt-5">
            <div className="mb-2 flex items-start justify-between gap-3">
              <div>
                <p className="label-caps">{selected === today ? "Hoje" : "Dia selecionado"}</p>
                <h2 className="mt-1 text-xl font-semibold tracking-tight">{capitalize(formatDateLong(selected))}</h2>
              </div>
              <SheetButton title="Novo compromisso" ariaLabel="Novo compromisso neste dia" icon={<Plus className="size-4" />} variant="secondary" size="icon-sm">
                <EventForm defaults={{ date: selected, category: "pessoal" }} googleConnected={googleConnected} />
              </SheetButton>
            </div>
            <AgendaTimeline
              items={day.items}
              nowTime={selected === today ? now.time : selected < today ? "99:99" : undefined}
              events={eventDefaults}
              googleConnected={googleConnected}
            />
            {day.untimedTasks.length > 0 && (
              <div className="mt-4 border-t border-line pt-3">
                <p className="label-caps mb-1">Tarefas do dia</p>
                <div className="divide-y divide-line">
                  {day.untimedTasks.map((t) => (
                    <TaskCheckbox
                      key={t.id}
                      today={today}
                      task={{ id: t.id, title: t.title, dueDate: t.dueDate, dueTime: t.dueTime, priority: t.priority, category: t.category, repeat: t.repeat, completed: false, createdBy: t.createdBy }}
                    />
                  ))}
                </div>
              </div>
            )}
            {!googleConnected && (
              <p className="mt-5 text-xs leading-relaxed text-dim">
                Quer ver também os eventos do Google Agenda? Conecte em{" "}
                <Link href="/ajustes#integracoes" className="text-accent-bright underline decoration-accent-bright/40 underline-offset-2 hover:decoration-accent-bright">
                  Ajustes › Integrações
                </Link>
                .
              </p>
            )}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
