"use client";

import { Check } from "lucide-react";
import { useOptimistic, useTransition } from "react";
import { toast } from "sonner";
import { toggleHabit } from "@/app/(app)/agenda/actions";
import { haptic } from "@/lib/client/timer";
import { cn } from "@/lib/cn";
import { weekdayOf, weekdayShort } from "@/lib/dates";

export type HabitLite = { id: string; name: string; targetDays: number[]; doneDates: string[] };

function HabitRow({ habit, days, today }: { habit: HabitLite; days: string[]; today: string }) {
  const [pending, startTransition] = useTransition();
  const [done, setDone] = useOptimistic(habit.doneDates, (state: string[], change: { date: string; value: boolean }) =>
    change.value ? [...state, change.date] : state.filter((d) => d !== change.date),
  );
  const toggle = (date: string) => {
    const value = !done.includes(date);
    if (value) haptic(10);
    startTransition(async () => {
      setDone({ date, value });
      const result = await toggleHabit(habit.id, date, value);
      if (!result.ok) toast.error(result.error);
    });
  };
  const todayTarget = habit.targetDays.includes(weekdayOf(today));
  const doneToday = done.includes(today);
  return (
    <li className={cn("flex items-center gap-3 py-3", pending && "opacity-80")}>
      <button
        type="button"
        onClick={() => toggle(today)}
        aria-pressed={doneToday}
        aria-label={doneToday ? `Desmarcar hoje: ${habit.name}` : `Marcar hoje: ${habit.name}`}
        className={cn(
          "flex size-10 shrink-0 items-center justify-center rounded-xl border-2 transition-all active:scale-90",
          doneToday ? "border-go-fill bg-go-fill text-white" : todayTarget ? "border-line-strong text-surface-4 hover:border-leaf hover:text-leaf" : "border-line text-surface-4",
        )}
      >
        <Check key={doneToday ? "feito" : "aberto"} className={cn("size-5", doneToday && "check-pop")} strokeWidth={doneToday ? 3 : 2} />
      </button>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[15px] font-medium text-fg">{habit.name}</p>
        <div className="mt-0.5 flex gap-0.5">
          {days.map((d) => {
            const target = habit.targetDays.includes(weekdayOf(d));
            const isDone = done.includes(d);
            const future = d > today;
            return (
              <button
                key={d}
                type="button"
                disabled={future}
                onClick={() => toggle(d)}
                title={`${weekdayShort(weekdayOf(d))}${isDone ? " · feito" : ""}`}
                aria-label={`${weekdayShort(weekdayOf(d))}: ${isDone ? "feito" : "não feito"}`}
                className="group flex h-9 w-8 flex-col items-center justify-center gap-1 rounded-lg disabled:cursor-default"
              >
                <span
                  className={cn(
                    "size-2.5 rounded-full transition-colors",
                    isDone ? "bg-accent" : target ? (future ? "bg-surface-4" : "border border-accent-line bg-transparent") : "bg-surface-3",
                    d === today && "ring-2 ring-accent/30 ring-offset-1 ring-offset-surface",
                  )}
                />
                <span className="text-xs font-semibold text-dim">{weekdayShort(weekdayOf(d)).slice(0, 1)}</span>
              </button>
            );
          })}
        </div>
      </div>
    </li>
  );
}

export function HabitTracker({ habits, days, today }: { habits: HabitLite[]; days: string[]; today: string }) {
  return (
    <ul className="divide-y divide-line">
      {habits.map((h) => (
        <HabitRow key={h.id} habit={h} days={days} today={today} />
      ))}
    </ul>
  );
}
