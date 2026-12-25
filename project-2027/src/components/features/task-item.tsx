"use client";

import { Check } from "lucide-react";
import { useOptimistic, useTransition } from "react";
import { toast } from "sonner";
import { toggleTask } from "@/app/(app)/agenda/actions";
import { haptic } from "@/lib/client/timer";
import { cn } from "@/lib/cn";
import { relativeDayLabel } from "@/lib/dates";

export type TaskLite = {
  id: string;
  title: string;
  dueDate: string | null;
  dueTime: string | null;
  priority: number;
  category: string;
  repeat: string;
  completed: boolean;
  createdBy?: string;
};

export function TaskCheckbox({ task, today, children }: { task: TaskLite; today: string; children?: React.ReactNode }) {
  const [pending, startTransition] = useTransition();
  const [completed, setCompleted] = useOptimistic(task.completed);
  const overdue = !completed && task.dueDate !== null && task.dueDate < today;
  return (
    <div className={cn("flex items-start gap-3 py-2.5", pending && "opacity-70")}>
      <button
        type="button"
        role="checkbox"
        aria-checked={completed}
        aria-label={completed ? `Reabrir: ${task.title}` : `Concluir: ${task.title}`}
        onClick={() => {
          if (!completed) haptic(10);
          startTransition(async () => {
            setCompleted(!completed);
            const result = await toggleTask(task.id, !completed);
            if (!result.ok) toast.error(result.error);
          });
        }}
        className={cn(
          // A área de toque vai além da caixinha (44 px), sem mudar o visual.
          "relative mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-lg border-2 transition-colors before:absolute before:-inset-2.5 before:content-['']",
          completed ? "border-accent bg-accent text-white" : task.priority === 1 ? "border-warn-line hover:border-warn" : "border-line-strong hover:border-accent",
        )}
      >
        {completed && <Check className="check-pop size-3.5" strokeWidth={3} />}
      </button>
      <div className="min-w-0 flex-1">
        <p className={cn("text-[15px] leading-snug text-fg", completed && "text-dim line-through")}>{task.title}</p>
        <p className="mt-0.5 flex flex-wrap gap-x-2 text-xs text-muted">
          {task.dueDate && (
            <span className={cn(overdue && "font-semibold text-danger")}>
              {overdue ? "Atrasada · " : ""}
              {relativeDayLabel(task.dueDate, today)}
              {task.dueTime ? ` · ${task.dueTime}` : ""}
            </span>
          )}
          {task.repeat !== "none" && <span>Repete</span>}
          {task.priority === 1 && <span className="text-warn">Prioridade alta</span>}
          {task.createdBy === "assistente" && <span>Criada pelo assistente</span>}
        </p>
      </div>
      {children}
    </div>
  );
}
