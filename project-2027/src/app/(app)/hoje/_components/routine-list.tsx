"use client";

import { useState, type ReactNode } from "react";
import { ChevronIcon } from "@/components/ui/symbols";
import { cn } from "@/lib/cn";

/**
 * A rotina em ordem de horário. À vista ficam os itens principais (o que está marcado e a próxima refeição);
 * "Ver o dia inteiro" mostra tudo, do acordar ao dormir, sem fechar o que já estava aberto.
 */
export function RoutineList({ items }: { items: Array<{ key: string; card: string; main: boolean; node: ReactNode }> }) {
  const [all, setAll] = useState(false);
  const shown = all ? items : items.filter((i) => i.main);
  return (
    <>
      {shown.length > 0 ? (
        <ol className="u-gap-21 flex flex-col" aria-label="Rotina de hoje, por horário">
          {shown.map((i) => (
            <li key={i.key} data-card={i.card}>
              {i.node}
            </li>
          ))}
        </ol>
      ) : (
        <p className="num u-px-7 u-text-44 leading-snug text-fg">Nada mais marcado para hoje.</p>
      )}
      {items.some((i) => !i.main) && (
        <button type="button" onClick={() => setAll((v) => !v)} aria-expanded={all} className="num u-mt-10 u-gap-14 u-text-41 mx-auto flex min-h-11 items-center px-3 font-bold leading-none text-go">
          {all ? "Ver só o principal" : "Ver o dia inteiro"}
          <ChevronIcon className={cn("u-size-36 transition-transform duration-200 motion-reduce:transition-none", all && "rotate-180")} />
        </button>
      )}
    </>
  );
}
