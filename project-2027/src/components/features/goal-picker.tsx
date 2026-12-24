"use client";

import { useState, type FormEvent } from "react";
import { ChipGroup } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { MAX_GOALS } from "@/lib/profile-options";

/**
 * Objetivos como etiquetas, com o limite explicado na hora: a quarta escolha não entra em silêncio
 * nem abre uma janela de aviso.
 */
export function GoalPicker({ options, defaultValue = [] }: { options: Array<{ value: string; label: string }>; defaultValue?: string[] }) {
  const [count, setCount] = useState(defaultValue.length);
  const [full, setFull] = useState(false);

  const onChange = (event: FormEvent<HTMLDivElement>) => {
    const box = event.target as HTMLInputElement;
    const chosen = event.currentTarget.querySelectorAll("input:checked").length;
    if (box.checked && chosen > MAX_GOALS) {
      box.checked = false;
      setFull(true);
      return;
    }
    setFull(false);
    setCount(chosen);
  };

  return (
    <div onChange={onChange}>
      <ChipGroup name="goals" options={options} size="sm" defaultValue={defaultValue} />
      <p role="status" className={cn("mt-2 text-xs leading-relaxed", full ? "text-warn" : "text-dim")}>
        {full ? `Você já escolheu ${MAX_GOALS}. Desmarque um para trocar.` : count === 0 ? "Nenhum escolhido." : `${count} de ${MAX_GOALS} ${count === 1 ? "escolhido" : "escolhidos"}.`}
      </p>
    </div>
  );
}
