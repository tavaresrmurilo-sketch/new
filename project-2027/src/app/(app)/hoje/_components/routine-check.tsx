"use client";

import { Check } from "lucide-react";
import { useOptimistic, useTransition } from "react";
import { toast } from "sonner";
import { toggleHabit, toggleTask } from "@/app/(app)/agenda/actions";
import { setMealStatus } from "@/app/(app)/nutricao/actions";
import { haptic } from "@/lib/client/timer";
import { cn } from "@/lib/cn";

/** O que o botão redondo marca: uma refeição planejada, uma tarefa ou um hábito de hoje. */
export type CheckTarget = { kind: "refeicao"; id: string } | { kind: "tarefa"; id: string } | { kind: "habito"; id: string; date: string };

function save(target: CheckTarget, done: boolean) {
  if (target.kind === "refeicao") return setMealStatus(target.id, done ? "feita" : "planejada");
  if (target.kind === "tarefa") return toggleTask(target.id, done);
  return toggleHabit(target.id, target.date, done);
}

/** Marcar e desmarcar em um toque, na hora na tela e confirmado pelo servidor. */
export function RoutineCheck({ target, title, done, className }: { target: CheckTarget; title: string; done: boolean; className?: string }) {
  const [pending, startTransition] = useTransition();
  const [checked, setChecked] = useOptimistic(done);
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={checked ? `Desmarcar: ${title}` : `Concluir: ${title}`}
      disabled={pending}
      onClick={() => {
        if (!checked) haptic(10);
        startTransition(async () => {
          setChecked(!checked);
          const result = await save(target, !checked);
          if (!result.ok) toast.error(result.error);
        });
      }}
      className={cn(
        "flex size-11 shrink-0 items-center justify-center rounded-full border-2 transition-[background-color,border-color,transform] active:scale-90 motion-reduce:active:scale-100",
        checked ? "border-ok bg-ok text-bg" : "border-line-strong bg-surface text-dim hover:border-leaf hover:text-ok",
        className,
      )}
    >
      <Check key={checked ? "feito" : "aberto"} className={cn("size-5", checked && "check-pop")} strokeWidth={checked ? 3 : 2} aria-hidden />
    </button>
  );
}
