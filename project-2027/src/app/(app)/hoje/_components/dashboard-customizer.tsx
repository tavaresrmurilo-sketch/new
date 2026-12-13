"use client";

import { ArrowDown, ArrowUp, RotateCcw } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { buttonClasses } from "@/components/ui/button";
import { useSheet } from "@/components/ui/sheet";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/cn";
import { DASHBOARD_CARDS, type DashboardCardId } from "@/lib/dashboard";
import { resetDashboardLayout, saveDashboardLayout } from "../actions";

const META = new Map(DASHBOARD_CARDS.map((c) => [c.id, c]));

/**
 * Personalização da tela Hoje: liga e desliga cartões e muda a ordem (botões acessíveis por toque,
 * teclado e leitor de tela). Salva na conta, então vale em todos os aparelhos.
 */
export function DashboardCustomizer({ order, hidden }: { order: DashboardCardId[]; hidden: DashboardCardId[] }) {
  const sheet = useSheet();
  const [items, setItems] = useState(() => order.map((id) => ({ id, visible: !hidden.includes(id) })));
  const [pending, startTransition] = useTransition();
  const visibleCount = items.filter((i) => i.visible).length;

  const move = (index: number, delta: -1 | 1) =>
    setItems((list) => {
      const next = [...list];
      const target = index + delta;
      if (target < 0 || target >= next.length) return list;
      [next[index], next[target]] = [next[target]!, next[index]!];
      return next;
    });

  const run = (action: () => Promise<{ ok: true; message?: string } | { ok: false; error: string }>) =>
    startTransition(async () => {
      const result = await action();
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      if (result.message) toast.success(result.message);
      sheet?.close();
    });

  return (
    <div>
      <ol className="space-y-2">
        {items.map((item, index) => {
          const meta = META.get(item.id)!;
          return (
            <li key={item.id} className={cn("flex items-center gap-2 rounded-2xl border p-3 transition-colors", item.visible ? "border-line bg-surface-2/60" : "border-dashed border-line bg-transparent")}>
              <button
                type="button"
                role="switch"
                aria-checked={item.visible}
                aria-label={`Mostrar ${meta.label}`}
                onClick={() => setItems((list) => list.map((i) => (i.id === item.id ? { ...i, visible: !i.visible } : i)))}
                className={cn("relative h-7 w-12 shrink-0 rounded-full p-0 transition-colors", item.visible ? "bg-accent" : "bg-surface-4")}
              >
                <span aria-hidden className={cn("absolute left-0 top-1 size-5 rounded-full bg-white shadow transition-transform duration-200 motion-reduce:transition-none", item.visible ? "translate-x-6" : "translate-x-1")} />
              </button>
              <div className="min-w-0 flex-1">
                <p className={cn("text-[15px] font-semibold", item.visible ? "text-fg" : "text-muted")}>{meta.label}</p>
                <p className="truncate text-xs text-dim">{meta.hint}</p>
              </div>
              <button
                type="button"
                onClick={() => move(index, -1)}
                disabled={index === 0}
                aria-label={`Mover ${meta.label} para cima`}
                className={buttonClasses("ghost", "icon-sm", "disabled:opacity-30")}
              >
                <ArrowUp className="size-4" />
              </button>
              <button
                type="button"
                onClick={() => move(index, 1)}
                disabled={index === items.length - 1}
                aria-label={`Mover ${meta.label} para baixo`}
                className={buttonClasses("ghost", "icon-sm", "disabled:opacity-30")}
              >
                <ArrowDown className="size-4" />
              </button>
            </li>
          );
        })}
      </ol>
      <p className="mt-3 text-xs text-dim" aria-live="polite">
        {visibleCount} de {items.length} cartões visíveis. A escolha fica salva na sua conta.
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={pending || visibleCount === 0}
          onClick={() =>
            run(() =>
              saveDashboardLayout(
                items.map((i) => i.id),
                items.filter((i) => !i.visible).map((i) => i.id),
              ),
            )
          }
          className={buttonClasses("primary", "lg")}
        >
          {pending ? <Spinner /> : "Salvar painel"}
        </button>
        <button type="button" disabled={pending} onClick={() => run(resetDashboardLayout)} className={buttonClasses("ghost", "lg")}>
          <RotateCcw className="size-4" /> Restaurar padrão
        </button>
      </div>
    </div>
  );
}
