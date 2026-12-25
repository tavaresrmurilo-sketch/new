import { BedDouble, Check, Dumbbell } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/cn";
import { weekdayOf, weekdayShort } from "@/lib/dates";

export type WeekDayInfo = {
  date: string;
  gymPlanned: boolean;
  workoutDone: boolean;
  rest: boolean;
  /** 0–1 dos hábitos do dia (null sem hábitos previstos). */
  habits: number | null;
};

/** Calendário da semana: treino previsto/feito, descanso e hábitos de cada dia. */
export function WeekStrip({ days, today }: { days: WeekDayInfo[]; today: string }) {
  const showHabits = days.some((d) => d.habits !== null);
  return (
    <div>
      <ol className="grid grid-cols-7 gap-1.5">
        {days.map((d) => {
          const isToday = d.date === today;
          const future = d.date > today;
          const missed = !future && !isToday && d.gymPlanned && !d.workoutDone;
          const status = d.workoutDone
            ? "treino feito"
            : d.rest
              ? "descanso"
              : d.gymPlanned
                ? missed
                  ? "treino previsto, não registrado"
                  : "treino previsto"
                : "sem treino";
          const habitsText = d.habits === null ? "" : `, hábitos ${Math.round(d.habits * 100)}%`;
          return (
            <li key={d.date}>
              <Link
                prefetch={false}
                href={`/agenda?d=${d.date}`}
                aria-current={isToday ? "date" : undefined}
                className={cn(
                  "flex flex-col items-center gap-1.5 rounded-2xl border px-1 py-2.5 transition-colors max-[374px]:px-0",
                  isToday ? "border-accent-line bg-accent-soft" : "border-line bg-surface-2/60 hover:border-line-strong",
                )}
              >
                <span className={cn("text-[10px] font-semibold uppercase tracking-wider max-[374px]:tracking-normal", isToday ? "text-accent-bright" : "text-dim")}>
                  {isToday ? "Hoje" : weekdayShort(weekdayOf(d.date))}
                </span>
                <span className={cn("num text-lg font-bold leading-none", future ? "text-muted" : "text-fg")}>{Number(d.date.slice(8, 10))}</span>
                <span className="flex h-6 items-center justify-center" aria-hidden>
                  {d.workoutDone ? (
                    <span className="flex size-6 items-center justify-center rounded-full bg-ok text-bg">
                      <Check className="size-3.5" strokeWidth={3} />
                    </span>
                  ) : d.rest ? (
                    <BedDouble className="size-4 text-dim" />
                  ) : d.gymPlanned ? (
                    <span className={cn("flex size-6 items-center justify-center rounded-full border", missed ? "border-line text-dim" : "border-accent-line text-accent-bright")}>
                      <Dumbbell className="size-3" />
                    </span>
                  ) : (
                    <span className="size-1.5 rounded-full bg-surface-4" />
                  )}
                </span>
                {showHabits && (
                  <span className="h-1 w-7 overflow-hidden rounded-full bg-surface-4" aria-hidden>
                    {d.habits !== null && d.habits > 0 && <span className="block h-full rounded-full bg-accent" style={{ width: `${Math.round(d.habits * 100)}%` }} />}
                  </span>
                )}
                {/* O nome do link é o próprio texto visível ("Seg 7"), completado para leitores de tela. */}
                <span className="sr-only">{`: ${status}${habitsText}`}</span>
              </Link>
            </li>
          );
        })}
      </ol>
      <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-dim">
        <span className="inline-flex items-center gap-1">
          <Dumbbell className="size-3 text-accent-bright" /> treino previsto
        </span>
        <span className="inline-flex items-center gap-1">
          <Check className="size-3 text-ok" /> feito
        </span>
        <span className="inline-flex items-center gap-1">
          <BedDouble className="size-3" /> descanso
        </span>
        {showHabits && (
          <span className="inline-flex items-center gap-1">
            <span className="h-1 w-3 rounded-full bg-accent" /> hábitos
          </span>
        )}
      </p>
    </div>
  );
}
