"use client";

import { Archive, Pencil } from "lucide-react";
import { useState } from "react";
import { ConfirmButton } from "@/components/ui/confirm-button";
import { Sheet } from "@/components/ui/sheet";
import { weekdayShort } from "@/lib/dates";
import { archiveHabit } from "../actions";
import { HabitForm } from "./habit-form";

type HabitRow = { id: string; name: string; targetDays: number[]; doneLast30: number };

export function HabitManager({ habits }: { habits: HabitRow[] }) {
  const [editing, setEditing] = useState<HabitRow | null>(null);
  return (
    <>
      <ul className="divide-y divide-line">
        {habits.map((h) => (
          <li key={h.id} className="flex items-center gap-3 py-3">
            <div className="min-w-0 flex-1">
              <p className="text-[15px] font-medium text-fg">{h.name}</p>
              <p className="mt-0.5 text-xs text-muted">
                {h.targetDays.length === 7 ? "Todos os dias" : [...h.targetDays].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map(weekdayShort).join(", ")} · {h.doneLast30}× nos últimos 30 dias
              </p>
            </div>
            <button type="button" onClick={() => setEditing(h)} className="flex size-9 items-center justify-center rounded-xl text-dim hover:bg-surface-2 hover:text-fg" aria-label={`Editar ${h.name}`}>
              <Pencil className="size-4" />
            </button>
            <ConfirmButton action={() => archiveHabit(h.id)} size="icon-sm" ariaLabel={`Arquivar ${h.name}`} confirmLabel="Arquivar?" className="w-auto min-w-9 px-2">
              <Archive className="size-4" />
            </ConfirmButton>
          </li>
        ))}
      </ul>
      <Sheet open={editing !== null} onClose={() => setEditing(null)} title="Editar hábito">
        {editing && <HabitForm defaults={editing} />}
      </Sheet>
    </>
  );
}
