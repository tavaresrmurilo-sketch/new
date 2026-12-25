"use client";

import { Search } from "lucide-react";
import { useMemo, useState } from "react";
import { chipClasses } from "@/components/ui/chip";
import { cn } from "@/lib/cn";
import { MUSCLE_GROUP_LABEL } from "@/lib/training/exercise-library";

import type { ExerciseOption } from "@/lib/training/options";

export type { ExerciseOption };

/** Lista pesquisável de exercícios; o escolhido vai no campo oculto `exerciseId`. */
export function ExercisePicker({ options, name = "exerciseId", onPick }: { options: ExerciseOption[]; name?: string; onPick?: (o: ExerciseOption) => void }) {
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState<string>("");
  const [selected, setSelected] = useState<string>("");
  const groups = useMemo(() => [...new Set(options.map((o) => o.muscleGroup))], [options]);
  const filtered = useMemo(() => {
    const q = query
      .toLowerCase()
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "");
    return options.filter(
      (o) =>
        (!group || o.muscleGroup === group) &&
        (!q ||
          o.name
            .toLowerCase()
            .normalize("NFD")
            .replace(/[̀-ͯ]/g, "")
            .includes(q)),
    );
  }, [options, query, group]);

  return (
    <div>
      <input type="hidden" name={name} value={selected} />
      <div className="relative">
        <Search className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-dim" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar exercício"
          className="h-11 w-full rounded-xl border border-line-strong bg-surface pl-10 pr-4 text-base text-fg placeholder:text-dim focus:border-accent focus:outline-2 focus:-outline-offset-1 focus:outline-accent-line"
          aria-label="Buscar exercício"
        />
      </div>
      <div className="no-scrollbar -mx-1 mt-3 flex gap-1.5 overflow-x-auto px-1 pb-1">
        <button type="button" onClick={() => setGroup("")} aria-pressed={group === ""} className={chipClasses(group === "", "h-9 px-3")}>
          Todos
        </button>
        {groups.map((g) => (
          <button key={g} type="button" onClick={() => setGroup(g)} aria-pressed={group === g} className={chipClasses(group === g, "h-9 px-3")}>
            {MUSCLE_GROUP_LABEL[g as keyof typeof MUSCLE_GROUP_LABEL] ?? g}
          </button>
        ))}
      </div>
      <ul className="mt-2 max-h-64 divide-y divide-line overflow-y-auto rounded-2xl border border-line bg-surface-2" role="listbox" aria-label="Exercícios">
        {filtered.length === 0 && <li className="px-4 py-6 text-center text-sm text-muted">Nenhum exercício encontrado.</li>}
        {filtered.map((o) => (
          <li key={o.id}>
            <button
              type="button"
              role="option"
              aria-selected={selected === o.id}
              onClick={() => {
                setSelected(o.id);
                onPick?.(o);
              }}
              className={cn("flex w-full items-center justify-between gap-3 px-4 py-3 text-left", selected === o.id ? "bg-accent-soft" : "hover:bg-surface-3")}
            >
              <span className="min-w-0">
                <span className={cn("block truncate text-[15px] font-medium", selected === o.id ? "text-accent-bright" : "text-fg")}>{o.name}</span>
                <span className="block truncate text-xs text-muted">
                  {MUSCLE_GROUP_LABEL[o.muscleGroup as keyof typeof MUSCLE_GROUP_LABEL] ?? o.muscleGroup} · {o.equipment}
                  {o.custom ? " · seu" : ""}
                </span>
              </span>
              {selected === o.id && <span className="text-xs font-bold text-accent-bright">Selecionado</span>}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
