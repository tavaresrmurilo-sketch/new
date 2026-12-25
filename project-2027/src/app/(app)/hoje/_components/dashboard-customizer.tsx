"use client";

import { ArrowDown, ArrowUp, RotateCcw } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { buttonClasses } from "@/components/ui/button";
import { useSheet } from "@/components/ui/sheet";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/cn";
import { DASHBOARD_CARDS, type DashboardCardId, type DashboardZone } from "@/lib/dashboard";
import { resetDashboardLayout, saveDashboardLayout } from "../actions";

const META = new Map(DASHBOARD_CARDS.map((c) => [c.id, c]));
const ZONES: ReadonlyArray<{ zone: DashboardZone; title: string; hint: string }> = [
  { zone: "topo", title: "No alto", hint: "Sempre à vista" },
  { zone: "rotina", title: "Na rotina do dia", hint: "Em ordem de horário" },
  { zone: "abaixo", title: "Acompanhamento", hint: "Na ordem que você quiser" },
];

/**
 * Personalização da tela Hoje: liga e desliga cada parte e muda a ordem dos cartões de acompanhamento
 * (botões acessíveis por toque, teclado e leitor de tela). Salva na conta, então vale em todos os aparelhos.
 */
export function DashboardCustomizer({ order, hidden }: { order: DashboardCardId[]; hidden: DashboardCardId[] }) {
  const sheet = useSheet();
  const [items, setItems] = useState(() => order.map((id) => ({ id, visible: !hidden.includes(id) })));
  const [pending, startTransition] = useTransition();
  const visibleCount = items.filter((i) => i.visible).length;
  const inZone = (zone: DashboardZone) => items.filter((i) => META.get(i.id)!.zone === zone);

  /** Troca de lugar com o vizinho da mesma parte da tela. */
  const move = (id: DashboardCardId, delta: -1 | 1) =>
    setItems((list) => {
      const peers = list.filter((i) => META.get(i.id)!.zone === META.get(id)!.zone);
      const other = peers[peers.findIndex((i) => i.id === id) + delta];
      if (!other) return list;
      const next = [...list];
      const a = next.findIndex((i) => i.id === id);
      const b = next.findIndex((i) => i.id === other.id);
      [next[a], next[b]] = [next[b]!, next[a]!];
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
      <div className="space-y-5">
        {ZONES.map(({ zone, title, hint }) => {
          const rows = inZone(zone);
          return (
            <section key={zone} aria-label={title}>
              <h3 className="flex items-baseline justify-between gap-3">
                <span className="label-caps">{title}</span>
                <span className="text-xs text-dim">{hint}</span>
              </h3>
              <ol className="mt-2 divide-y divide-line rounded-2xl border border-line">
                {rows.map((item, index) => {
                  const meta = META.get(item.id)!;
                  return (
                    <li key={item.id} className="flex items-center gap-2.5 px-3 py-2">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={item.visible}
                        aria-label={`Mostrar ${meta.label}`}
                        onClick={() => setItems((list) => list.map((i) => (i.id === item.id ? { ...i, visible: !i.visible } : i)))}
                        className={cn("relative h-7 w-12 shrink-0 rounded-full p-0 transition-colors before:absolute before:-inset-y-2 before:inset-x-0 before:content-['']", item.visible ? "bg-accent" : "bg-surface-4")}
                      >
                        <span aria-hidden className={cn("absolute left-0 top-1 size-5 rounded-full bg-white shadow transition-transform duration-200 motion-reduce:transition-none", item.visible ? "translate-x-6" : "translate-x-1")} />
                      </button>
                      <div className="min-w-0 flex-1 py-1">
                        <p className={cn("text-[15px] font-semibold leading-snug", item.visible ? "text-fg" : "text-muted")}>{meta.label}</p>
                        <p className="text-xs leading-snug text-dim">{meta.hint}</p>
                      </div>
                      {zone === "abaixo" && (
                        <div className="flex shrink-0">
                          <button type="button" onClick={() => move(item.id, -1)} disabled={index === 0} aria-label={`Mover ${meta.label} para cima`} className={buttonClasses("ghost", "icon", "w-9 disabled:opacity-30")}>
                            <ArrowUp className="size-4" />
                          </button>
                          <button type="button" onClick={() => move(item.id, 1)} disabled={index === rows.length - 1} aria-label={`Mover ${meta.label} para baixo`} className={buttonClasses("ghost", "icon", "w-9 disabled:opacity-30")}>
                            <ArrowDown className="size-4" />
                          </button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ol>
            </section>
          );
        })}
      </div>
      <p className="mt-3 text-xs text-dim" aria-live="polite">
        {visibleCount} de {items.length} partes visíveis. A escolha fica salva na sua conta.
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
