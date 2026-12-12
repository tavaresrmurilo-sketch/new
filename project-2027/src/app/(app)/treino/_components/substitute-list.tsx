"use client";

import { Repeat2 } from "lucide-react";
import { useMemo } from "react";
import { Badge } from "@/components/ui/badge";
import { ActionButton } from "@/components/ui/confirm-button";
import { EQUIPMENT_LABEL, findSubstitutes, type EquipmentTag, type SubstituteCandidate } from "@/lib/training/equipment";
import { MUSCLE_GROUP_LABEL } from "@/lib/training/exercise-library";
import type { ExerciseOption } from "@/lib/training/options";

type Result = { ok: true; message?: string } | { ok: false; error: string } | void;

/**
 * Alternativas para um exercício: mesmo grupo muscular, de preferência possíveis com os
 * equipamentos da pessoa. Com `onPick`, cada uma tem o botão "Trocar".
 */
export function SubstituteList({
  target,
  options,
  equipment,
  equipmentInformed,
  onPick,
  limit = 5,
}: {
  target: SubstituteCandidate;
  options: ExerciseOption[];
  equipment: EquipmentTag[];
  equipmentInformed: boolean;
  onPick?: (exerciseId: string) => Promise<Result>;
  limit?: number;
}) {
  const subs = useMemo(() => findSubstitutes(target, options, new Set(equipment), limit), [target, options, equipment, limit]);
  if (subs.length === 0) return <p className="text-sm text-muted">Nenhuma alternativa na biblioteca para este grupo muscular.</p>;
  return (
    <div>
      <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface-2" aria-label={`Alternativas para ${target.name}`}>
        {subs.map((s) => (
          <li key={s.id} className="flex items-center gap-3 px-4 py-3">
            <div className="min-w-0 flex-1">
              <p className="truncate text-[15px] font-medium text-fg">{s.name}</p>
              <p className="mt-0.5 truncate text-xs text-muted">
                {MUSCLE_GROUP_LABEL[s.muscleGroup as keyof typeof MUSCLE_GROUP_LABEL] ?? s.muscleGroup} · {s.equipment}
              </p>
              {!s.doable && (
                <Badge tone="warn" className="mt-1.5">
                  Precisa de {s.missing.map((m) => EQUIPMENT_LABEL[m].toLowerCase()).join(" e ")}
                </Badge>
              )}
            </div>
            {onPick && (
              <ActionButton action={() => onPick(s.id)} variant={s.doable ? "secondary" : "ghost"} size="sm" ariaLabel={`Trocar por ${s.name}`}>
                <Repeat2 className="size-3.5" /> Trocar
              </ActionButton>
            )}
          </li>
        ))}
      </ul>
      <p className="mt-2 text-[11px] leading-relaxed text-dim">
        {equipmentInformed ? "Considerando os equipamentos que você informou em Ajustes." : "Considerando o seu local de treino. Informe seus equipamentos em Ajustes para sugestões mais precisas."}
      </p>
    </div>
  );
}
