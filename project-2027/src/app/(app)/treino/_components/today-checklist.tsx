"use client";

import { CheckCheck } from "lucide-react";
import { startTransition, useOptimistic } from "react";
import { toast } from "sonner";
import { buttonClasses } from "@/components/ui/button";
import Link from "@/components/ui/link";
import { showFailure } from "@/lib/client/notices";
import { cn } from "@/lib/cn";
import { setExerciseDone } from "../actions";

export type ChecklistRow = {
  position: number;
  name: string;
  /** "3 × 8-12 · 20 kg · descanso 90 s" */
  planned: string;
  totalSets: number;
  doneSets: number;
  /** O que foi registrado ("3 de 3 séries · 20 kg × 8, 8, 8"); null sem treino aberto. */
  realized: string | null;
};

/**
 * Ficha do dia com marcação direta: um toque marca o exercício inteiro (todas as séries, com os
 * valores da ficha) e outro desfaz. Sem treino aberto, o primeiro toque abre o treino desta ficha;
 * a ficha em si não muda. Para ajustar carga e repetições série a série, "Abrir treino".
 */
export function TodayChecklist({ planId, sessionId, rows }: { planId: string | null; sessionId: string | null; rows: ChecklistRow[] }) {
  const [view, setView] = useOptimistic(rows, (state, update: { position: number; done: boolean }) =>
    state.map((r) => (r.position === update.position ? { ...r, doneSets: update.done ? r.totalSets : 0 } : r)),
  );
  const totalSets = view.reduce((sum, r) => sum + r.totalSets, 0);
  const doneSets = view.reduce((sum, r) => sum + r.doneSets, 0);
  const doneExercises = view.filter((r) => r.totalSets > 0 && r.doneSets === r.totalSets).length;
  const pct = totalSets ? Math.round((doneSets / totalSets) * 100) : 0;

  function toggle(row: ChecklistRow) {
    const done = !(row.totalSets > 0 && row.doneSets === row.totalSets);
    startTransition(async () => {
      setView({ position: row.position, done });
      try {
        const result = await setExerciseDone({ sessionId, planId, position: row.position, done });
        if (!result.ok) toast.error(result.error);
      } catch (error) {
        showFailure(error, "Sem conexão: tente marcar de novo.");
      }
    });
  }

  return (
    <div>
      <div className="mb-3">
        <div className="flex items-baseline justify-between gap-2 text-xs text-muted">
          <span>
            <span className="num font-semibold text-fg">{doneExercises}</span> de {view.length} exercícios · <span className="num font-semibold text-fg">{doneSets}</span> de {totalSets} séries
          </span>
          <span className="num font-semibold text-fg">{pct}%</span>
        </div>
        <div className="bar-track mt-2" role="progressbar" aria-label="Progresso do treino de hoje" aria-valuemin={0} aria-valuemax={totalSets} aria-valuenow={doneSets} aria-valuetext={`${pct}% das séries`}>
          <div className="bar-fill transition-[width] duration-300" style={{ width: `${pct}%` }} />
        </div>
      </div>
      <ol className="divide-y divide-line rounded-2xl border border-line">
        {view.map((row, i) => {
          const done = row.totalSets > 0 && row.doneSets === row.totalSets;
          const partial = !done && row.doneSets > 0;
          return (
            <li key={row.position} className={cn("flex items-center gap-3 px-3 py-3 sm:px-4", done && "bg-ok-soft/40")}>
              <button
                type="button"
                onClick={() => toggle(row)}
                aria-pressed={done}
                aria-label={done ? `Desfazer conclusão de ${row.name}` : `${i + 1}. Marcar ${row.name} como concluído`}
                className={cn(
                  "num flex size-11 shrink-0 items-center justify-center rounded-2xl border text-sm font-bold transition-all active:scale-90",
                  done ? "border-ok bg-ok text-bg" : partial ? "border-accent-line bg-accent-soft text-accent-bright" : "border-line-strong bg-surface-2 text-muted hover:text-fg",
                )}
              >
                {done ? <CheckCheck className="check-pop size-5" strokeWidth={2.5} /> : i + 1}
              </button>
              <div className="min-w-0 flex-1">
                <p className={cn("truncate text-[15px] font-medium", done ? "text-ok" : "text-fg")}>{row.name}</p>
                <p className="text-pretty text-xs text-muted">
                  <span className="font-medium text-fg">Planejado:</span> {row.planned}
                </p>
                {row.realized && row.doneSets > 0 && (
                  <p className={cn("text-xs", done ? "text-ok" : "text-muted")}>
                    <span className="font-medium text-fg">Feito:</span> {row.realized}
                  </p>
                )}
                {!row.realized && partial && <p className="text-xs text-muted">{row.doneSets} de {row.totalSets} séries</p>}
              </div>
            </li>
          );
        })}
      </ol>
      {sessionId && (
        <div className="mt-4 flex flex-wrap gap-2">
          <Link href={`/treino/sessao/${sessionId}`} className={buttonClasses("secondary", "lg")}>
            Ajustar cargas e repetições
          </Link>
          <Link href={`/treino/sessao/${sessionId}?concluir=1`} className={buttonClasses(doneSets > 0 ? "primary" : "ghost", "lg")}>
            Concluir treino
          </Link>
        </div>
      )}
    </div>
  );
}
