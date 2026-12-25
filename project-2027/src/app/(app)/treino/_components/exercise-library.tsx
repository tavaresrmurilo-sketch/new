"use client";

import { ChevronRight, PlayCircle, Search } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { ExerciseInfo } from "@/components/features/exercise-info";
import { Badge } from "@/components/ui/badge";
import { ConfirmButton } from "@/components/ui/confirm-button";
import { Sheet } from "@/components/ui/sheet";
import { cn } from "@/lib/cn";
import { canDoWith, type EquipmentTag } from "@/lib/training/equipment";
import { CATEGORY_LABEL, MUSCLE_GROUP_LABEL } from "@/lib/training/exercise-library";
import type { ExerciseDetails } from "@/lib/training/options";
import { archiveExercise } from "../actions";
import { SubstituteList } from "./substitute-list";

export type LibraryItem = {
  id: string;
  name: string;
  muscleGroup: string;
  category: string;
  equipment: string;
  measure: string;
  custom: boolean;
  usedInPlans: number;
  details: ExerciseDetails;
};

const normalize = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");

const groupLabel = (g: string) => MUSCLE_GROUP_LABEL[g as keyof typeof MUSCLE_GROUP_LABEL] ?? g;
const categoryLabel = (c: string) => CATEGORY_LABEL[c as keyof typeof CATEGORY_LABEL] ?? c;

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={active} className={cn("h-9 shrink-0 rounded-full px-4 text-[13px] font-semibold transition-colors", active ? "bg-accent text-white" : "bg-surface-3 text-muted hover:text-fg")}>
      {children}
    </button>
  );
}

export function ExerciseLibrary({ items, equipment, equipmentInformed }: { items: LibraryItem[]; equipment: EquipmentTag[]; equipmentInformed: boolean }) {
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState("");
  const [category, setCategory] = useState("");
  const [onlyDoable, setOnlyDoable] = useState(false);
  const [selected, setSelected] = useState<LibraryItem | null>(null);
  const available = useMemo(() => new Set(equipment), [equipment]);
  const groups = useMemo(() => [...new Set(items.map((i) => i.muscleGroup))], [items]);
  const categories = useMemo(() => [...new Set(items.map((i) => i.category))], [items]);
  const filtered = useMemo(() => {
    const q = normalize(query.trim());
    return items.filter(
      (i) =>
        (!group || i.muscleGroup === group) &&
        (!category || i.category === category) &&
        (!onlyDoable || i.custom || canDoWith(i.equipment, available)) &&
        (!q || normalize(i.name).includes(q) || normalize(i.equipment).includes(q)),
    );
  }, [items, query, group, category, onlyDoable, available]);
  const sections = useMemo(() => {
    const map = new Map<string, LibraryItem[]>();
    for (const item of filtered) map.set(item.muscleGroup, [...(map.get(item.muscleGroup) ?? []), item]);
    return [...map.entries()];
  }, [filtered]);
  const options = useMemo(
    () => items.map((i) => ({ id: i.id, name: i.name, muscleGroup: i.muscleGroup, category: i.category, equipment: i.equipment, measure: i.measure, custom: i.custom })),
    [items],
  );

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
          className="h-12 w-full rounded-2xl border border-line bg-surface pl-11 pr-4 text-base text-fg placeholder:text-dim focus:border-accent focus:outline-none"
        />
      </div>
      <div className="no-scrollbar -mx-4 mt-3 flex gap-1.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0" role="group" aria-label="Grupo muscular">
        <Chip active={group === ""} onClick={() => setGroup("")}>
          Todos · {items.length}
        </Chip>
        {groups.map((g) => (
          <Chip key={g} active={group === g} onClick={() => setGroup(g)}>
            {groupLabel(g)}
          </Chip>
        ))}
      </div>
      <div className="no-scrollbar -mx-4 mt-2 flex gap-1.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0" role="group" aria-label="Tipo de exercício">
        <Chip active={category === ""} onClick={() => setCategory("")}>
          Todos os tipos
        </Chip>
        {categories.map((c) => (
          <Chip key={c} active={category === c} onClick={() => setCategory(c)}>
            {categoryLabel(c)}
          </Chip>
        ))}
      </div>
      <label className="mt-3 flex cursor-pointer items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-3">
        <input type="checkbox" checked={onlyDoable} onChange={(e) => setOnlyDoable(e.target.checked)} className="size-5 accent-[var(--color-accent)]" />
        <span className="min-w-0 flex-1 text-sm text-fg">
          Só o que dá para fazer com os meus equipamentos
          <span className="block text-xs text-muted">
            {equipmentInformed ? "Equipamentos informados em Ajustes." : "Sem equipamentos informados: usando o padrão do seu local de treino."}{" "}
            <Link href="/ajustes#objetivos" className="text-accent-bright underline decoration-accent-bright/40 underline-offset-2 hover:decoration-accent-bright">
              Ajustar
            </Link>
          </span>
        </span>
      </label>

      <p className="mt-4 text-xs text-dim" aria-live="polite">
        {filtered.length} {filtered.length === 1 ? "exercício" : "exercícios"}
      </p>
      {sections.length === 0 && <p className="py-12 text-center text-sm text-muted">Nenhum exercício encontrado com esses filtros.</p>}
      {sections.map(([g, list]) => (
        <section key={g} className="mt-5">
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
                      {categoryLabel(item.category)} · {item.equipment}
                      {item.measure === "tempo" ? " · por tempo" : ""}
                    </p>
                  </div>
                  {item.details.demo && <PlayCircle className="size-4 shrink-0 text-accent-bright" aria-label="Com demonstração animada" />}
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
          <div className="space-y-6">
            <ExerciseInfo exercise={selected.details} />
            <p className="text-xs text-dim">
              {selected.usedInPlans > 0 ? `Presente em ${selected.usedInPlans} ficha${selected.usedInPlans > 1 ? "s" : ""}.` : "Ainda não está em nenhuma ficha."} Ajuste cargas e volumes ao seu nível; se puder, conte com um profissional.
            </p>
            <div className="border-t border-line pt-5">
              <p className="label-caps mb-2">Alternativas</p>
              <SubstituteList
                target={{ id: selected.id, name: selected.name, muscleGroup: selected.muscleGroup, category: selected.category, equipment: selected.equipment, measure: selected.measure }}
                options={options}
                equipment={equipment}
                equipmentInformed={equipmentInformed}
                limit={4}
              />
            </div>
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
