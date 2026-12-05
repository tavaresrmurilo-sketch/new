"use client";

import { ChevronRight, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { ConfirmButton } from "@/components/ui/confirm-button";
import { Sheet } from "@/components/ui/sheet";
import { cn } from "@/lib/cn";
import { CATEGORY_LABEL, MUSCLE_GROUP_LABEL } from "@/lib/training/exercise-library";
import { archiveExercise } from "../actions";

export type LibraryItem = {
  id: string;
  name: string;
  muscleGroup: string;
  category: string;
  equipment: string;
  measure: string;
  instructions: string;
  safetyTips: string;
  divingBenefit: string;
  custom: boolean;
  usedInPlans: number;
};

const normalize = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");

const groupLabel = (g: string) => MUSCLE_GROUP_LABEL[g as keyof typeof MUSCLE_GROUP_LABEL] ?? g;

export function ExerciseLibrary({ items }: { items: LibraryItem[] }) {
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState("");
  const [selected, setSelected] = useState<LibraryItem | null>(null);
  const groups = useMemo(() => [...new Set(items.map((i) => i.muscleGroup))], [items]);
  const filtered = useMemo(() => {
    const q = normalize(query.trim());
    return items.filter(
      (i) => (!group || i.muscleGroup === group) && (!q || normalize(i.name).includes(q) || normalize(i.equipment).includes(q)),
    );
  }, [items, query, group]);
  const sections = useMemo(() => {
    const map = new Map<string, LibraryItem[]>();
    for (const item of filtered) map.set(item.muscleGroup, [...(map.get(item.muscleGroup) ?? []), item]);
    return [...map.entries()];
  }, [filtered]);

  return (
    <div>
      <div className="relative">
        <Search className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-dim" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar por nome ou equipamento"
          aria-label="Buscar exercício"
          className="h-12 w-full rounded-2xl border border-line bg-surface pl-11 pr-4 text-[15px] text-fg placeholder:text-dim focus:border-accent focus:outline-none"
        />
      </div>
      <div className="no-scrollbar -mx-4 mt-3 flex gap-1.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
        <button type="button" onClick={() => setGroup("")} aria-pressed={group === ""} className={cn("h-9 shrink-0 rounded-full px-4 text-[13px] font-semibold", group === "" ? "bg-fg text-black" : "bg-surface-3 text-muted")}>
          Todos · {items.length}
        </button>
        {groups.map((g) => (
          <button key={g} type="button" onClick={() => setGroup(g)} aria-pressed={group === g} className={cn("h-9 shrink-0 rounded-full px-4 text-[13px] font-semibold", group === g ? "bg-fg text-black" : "bg-surface-3 text-muted")}>
            {groupLabel(g)}
          </button>
        ))}
      </div>

      {sections.length === 0 && <p className="py-12 text-center text-sm text-muted">Nenhum exercício encontrado.</p>}
      {sections.map(([g, list]) => (
        <section key={g} className="mt-6">
          <h2 className="label-caps mb-2">
            {groupLabel(g)} <span className="text-dim">· {list.length}</span>
          </h2>
          <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface">
            {list.map((item) => (
              <li key={item.id}>
                <button type="button" onClick={() => setSelected(item)} className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors hover:bg-surface-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[15px] font-medium text-fg">{item.name}</p>
                    <p className="mt-0.5 truncate text-xs text-muted">
                      {CATEGORY_LABEL[item.category as keyof typeof CATEGORY_LABEL] ?? item.category} · {item.equipment}
                      {item.measure === "tempo" ? " · por tempo" : ""}
                    </p>
                  </div>
                  {item.custom && <Badge tone="accent">Meu</Badge>}
                  <ChevronRight className="size-4 shrink-0 text-dim" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}

      <Sheet open={selected !== null} onClose={() => setSelected(null)} title={selected?.name ?? "Exercício"}>
        {selected && (
          <div className="space-y-5 text-sm leading-relaxed">
            <div className="flex flex-wrap gap-2">
              <Badge>{groupLabel(selected.muscleGroup)}</Badge>
              <Badge>{CATEGORY_LABEL[selected.category as keyof typeof CATEGORY_LABEL] ?? selected.category}</Badge>
              <Badge>{selected.equipment}</Badge>
              {selected.measure === "tempo" && <Badge tone="accent">Registrado por tempo</Badge>}
            </div>
            {selected.instructions && (
              <div>
                <p className="label-caps mb-1.5">Como executar</p>
                <p className="whitespace-pre-line text-fg/90">{selected.instructions}</p>
              </div>
            )}
            {selected.safetyTips && (
              <div>
                <p className="label-caps mb-1.5 text-warn">Segurança</p>
                <p className="whitespace-pre-line text-muted">{selected.safetyTips}</p>
              </div>
            )}
            {selected.divingBenefit && (
              <div>
                <p className="label-caps mb-1.5 text-accent-bright">Para os saltos</p>
                <p className="whitespace-pre-line text-muted">{selected.divingBenefit}</p>
              </div>
            )}
            <p className="text-xs text-dim">
              {selected.usedInPlans > 0 ? `Presente em ${selected.usedInPlans} ficha${selected.usedInPlans > 1 ? "s" : ""}.` : "Ainda não está em nenhuma ficha."} Cargas e volumes devem ser definidos com o instrutor.
            </p>
            {selected.custom && (
              <div className="border-t border-line pt-4">
                <ConfirmButton
                  action={async () => {
                    const result = await archiveExercise(selected.id);
                    if (result.ok) setSelected(null);
                    return result;
                  }}
                  confirmLabel="Arquivar exercício?"
                >
                  Arquivar exercício
                </ConfirmButton>
                <p className="mt-2 text-xs text-dim">O histórico de treinos com este exercício é mantido.</p>
              </div>
            )}
          </div>
        )}
      </Sheet>
    </div>
  );
}
