"use client";

import { Check } from "lucide-react";
import { useOptimistic, useTransition } from "react";
import { toast } from "sonner";
import { toggleHabit, toggleTask } from "@/app/(app)/agenda/actions";
import { setMealStatus } from "@/app/(app)/nutricao/actions";
import { buttonClasses } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { haptic } from "@/lib/client/timer";
import { cn } from "@/lib/cn";

/** O que o botão marca: uma refeição planejada, uma tarefa ou um hábito de hoje. */
export type CheckTarget = { kind: "refeicao"; id: string } | { kind: "tarefa"; id: string } | { kind: "habito"; id: string; date: string };

function save(target: CheckTarget, done: boolean) {
  if (target.kind === "refeicao") return setMealStatus(target.id, done ? "feita" : "planejada");
  if (target.kind === "tarefa") return toggleTask(target.id, done);
  return toggleHabit(target.id, target.date, done);
}

/** Marca e desmarca na hora, na tela; o servidor confirma em seguida. */
function useCheck(target: CheckTarget, done: boolean) {
  const [pending, startTransition] = useTransition();
  const [checked, setChecked] = useOptimistic(done);
  const toggle = () => {
    if (!checked) haptic(10);
    startTransition(async () => {
      setChecked(!checked);
      const result = await save(target, !checked);
      if (!result.ok) toast.error(result.error);
    });
  };
  return { checked, pending, toggle };
}

/** Quadradinho de marcar, nas listas (hábitos do dia). */
export function RoutineCheck({ target, title, done, className }: { target: CheckTarget; title: string; done: boolean; className?: string }) {
  const { checked, pending, toggle } = useCheck(target, done);
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={checked ? `Desmarcar: ${title}` : `Concluir: ${title}`}
      disabled={pending}
      onClick={toggle}
      className={cn("group flex size-11 shrink-0 items-center justify-center active:scale-90 motion-reduce:active:scale-100", className)}
    >
      <span className={cn("flex size-8 items-center justify-center rounded-xl border-2 transition-colors", checked ? "border-go-fill bg-go-fill text-white" : "border-line-strong bg-surface text-transparent group-hover:border-leaf group-hover:text-leaf")}>
        <Check key={checked ? "feito" : "aberto"} className={cn("size-5", checked && "check-pop")} strokeWidth={3} aria-hidden />
      </span>
    </button>
  );
}

/** O botão verde do cartão: conclui a tarefa ou marca a refeição planejada como feita. Depois, permite desfazer. */
export function DoneButton({ target, title, done, label }: { target: CheckTarget; title: string; done: boolean; label: string }) {
  const { checked, pending, toggle } = useCheck(target, done);
  return (
    <button type="button" disabled={pending} onClick={toggle} aria-label={checked ? `Desfazer: ${title}` : `${label}: ${title}`} className={buttonClasses(checked ? "soft" : "primary", "card")}>
      {pending ? <Spinner /> : checked ? "Desfazer" : label}
    </button>
  );
}
