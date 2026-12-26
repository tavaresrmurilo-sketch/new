/**
 * Recordes pessoais detectados ao concluir um treino, comparando com tudo o que a pessoa já
 * registrou antes. Só conta como recorde quando existe uma marca anterior para superar (o
 * primeiro registro de um exercício não é recorde). Módulo puro.
 */
import { formatSeconds } from "@/lib/training/completion";
import { formatKg } from "@/lib/training/progress";

export type RecordKind = "carga" | "repeticoes" | "tempo";

export type WorkoutRecord = {
  exerciseId: string;
  name: string;
  kind: RecordKind;
  value: number;
  previous: number;
};

/** Melhores marcas anteriores de um exercício. */
export type PreviousBest = { maxLoad: number | null; maxBodyweightReps: number | null; maxDuration: number | null };

export type RecordSet = {
  exerciseId: string;
  name: string;
  measure: string;
  reps: number | null;
  loadKg: number | null;
  durationSec: number | null;
  completed: boolean;
};

export const RECORD_LABEL: Record<RecordKind, string> = {
  carga: "Maior carga",
  repeticoes: "Mais repetições numa série",
  tempo: "Maior tempo numa série",
};

const MIN_GAIN = 1e-6;

export function detectRecords(sets: readonly RecordSet[], previous: ReadonlyMap<string, PreviousBest>): WorkoutRecord[] {
  const byExercise = new Map<string, RecordSet[]>();
  for (const s of sets) {
    if (!s.completed) continue;
    byExercise.set(s.exerciseId, [...(byExercise.get(s.exerciseId) ?? []), s]);
  }
  const out: WorkoutRecord[] = [];
  for (const [exerciseId, list] of byExercise) {
    const prev = previous.get(exerciseId);
    if (!prev) continue;
    const name = list[0].name;
    if (list[0].measure === "tempo") {
      const best = Math.max(0, ...list.map((s) => s.durationSec ?? 0));
      if (prev.maxDuration && prev.maxDuration > 0 && best > prev.maxDuration + MIN_GAIN) {
        out.push({ exerciseId, name, kind: "tempo", value: best, previous: prev.maxDuration });
      }
      continue;
    }
    const loaded = list.filter((s) => (s.reps ?? 0) >= 1 && (s.loadKg ?? 0) > 0);
    if (loaded.length > 0) {
      const best = Math.max(...loaded.map((s) => s.loadKg ?? 0));
      if (prev.maxLoad && prev.maxLoad > 0 && best > prev.maxLoad + MIN_GAIN) {
        out.push({ exerciseId, name, kind: "carga", value: best, previous: prev.maxLoad });
      }
    }
    const bodyweight = list.filter((s) => (s.reps ?? 0) >= 1 && !((s.loadKg ?? 0) > 0));
    if (bodyweight.length > 0) {
      const best = Math.max(...bodyweight.map((s) => s.reps ?? 0));
      if (prev.maxBodyweightReps && prev.maxBodyweightReps > 0 && best > prev.maxBodyweightReps) {
        out.push({ exerciseId, name, kind: "repeticoes", value: best, previous: prev.maxBodyweightReps });
      }
    }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, "pt-BR") || a.kind.localeCompare(b.kind));
}

/** "62,5 kg (antes: 60 kg)", "15 repetições (antes: 12)", "1 min (antes: 45 s)". */
export function formatRecord(r: Pick<WorkoutRecord, "kind" | "value" | "previous">): string {
  switch (r.kind) {
    case "carga":
      return `${formatKg(r.value)} (antes: ${formatKg(r.previous)})`;
    case "repeticoes":
      return `${r.value} repetições (antes: ${r.previous})`;
    default:
      return `${formatSeconds(r.value)} (antes: ${formatSeconds(r.previous)})`;
  }
}

/** Lê com segurança a lista salva no banco (jsonb). */
export function parseStoredRecords(value: unknown): WorkoutRecord[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (r): r is WorkoutRecord =>
      typeof r === "object" &&
      r !== null &&
      typeof (r as WorkoutRecord).exerciseId === "string" &&
      typeof (r as WorkoutRecord).name === "string" &&
      ((r as WorkoutRecord).kind === "carga" || (r as WorkoutRecord).kind === "repeticoes" || (r as WorkoutRecord).kind === "tempo") &&
      typeof (r as WorkoutRecord).value === "number" &&
      typeof (r as WorkoutRecord).previous === "number",
  );
}
