/**
 * Séries de um exercício da ficha, uma a uma, como vêm da academia ou do personal: cada série com
 * as suas repetições (ou tempo, ex.: "30s") e a sua carga. Fichas antigas guardavam uma meta só
 * (séries × repetições e uma carga-alvo); para elas, as séries são a mesma meta repetida.
 */
import { decimalText } from "@/lib/number";

export type SetSchemeEntry = { reps: string; loadKg: number | null };

export const MAX_SETS = 12;
const MAX_LOAD_KG = 500;

type LegacyItem = { sets: number; reps: string; targetLoadKg: number | null; setScheme?: SetSchemeEntry[] | null };

/** Arredonda a carga para 0,25 kg (anilhas fracionadas) e descarta valores fora do razoável. */
export function cleanLoad(value: unknown): number | null {
  const n = typeof value === "string" ? Number(value.replace(",", ".").replace(/[^\d.]/g, "")) : typeof value === "number" ? value : NaN;
  if (!Number.isFinite(n) || n <= 0 || n > MAX_LOAD_KG) return null;
  return Math.round(n * 4) / 4;
}

/** Repetições ou tempo de uma série: "10", "8-12", "30s", "1min", "falha", "máx". */
export function cleanReps(value: unknown): string {
  if (typeof value === "number" && Number.isFinite(value)) return String(Math.max(0, Math.round(value)));
  if (typeof value !== "string") return "";
  return value
    .trim()
    .replace(/\s+/g, " ")
    .replace(/(\d)\s*(?:a|à|até)\s*(\d)/gi, "$1-$2")
    .replace(/\s*(segundos?|seg|s)\b/gi, "s")
    .slice(0, 20);
}

/** As séries da ficha: as prescritas uma a uma ou, nas fichas antigas, a mesma meta repetida. */
export function schemeOf(item: LegacyItem): SetSchemeEntry[] {
  if (Array.isArray(item.setScheme) && item.setScheme.length > 0) return item.setScheme.slice(0, MAX_SETS);
  const sets = Math.min(MAX_SETS, Math.max(1, item.sets || 1));
  return Array.from({ length: sets }, () => ({ reps: item.reps, loadKg: item.targetLoadKg }));
}

const allSame = <T,>(list: T[]) => list.every((v) => v === list[0]);

/** Campos resumidos da ficha (séries, repetições e carga da 1ª série), mantidos para compatibilidade. */
export function summarizeScheme(scheme: SetSchemeEntry[]): { sets: number; reps: string; targetLoadKg: number | null } {
  const reps = scheme.map((s) => s.reps || "—");
  return {
    sets: scheme.length,
    reps: (allSame(reps) ? reps[0]! : reps.join("/")).slice(0, 60),
    targetLoadKg: scheme.find((s) => s.loadKg !== null)?.loadKg ?? null,
  };
}

const kg = (n: number) => decimalText(n, 2);

/** Texto curto: "4 × 10 · 20 kg", "3 × 12/10/8 · 20/25/30 kg" ou "3 × 30s". */
export function describeScheme(scheme: SetSchemeEntry[]): string {
  if (scheme.length === 0) return "";
  const reps = scheme.map((s) => s.reps || "—");
  const loads = scheme.map((s) => s.loadKg);
  const repsText = allSame(reps) ? reps[0] : reps.join("/");
  const parts = [`${scheme.length} × ${repsText}`];
  if (loads.some((l) => l !== null)) {
    parts.push(allSame(loads) ? `${kg(loads[0]!)} kg` : `${loads.map((l) => (l === null ? "—" : kg(l))).join("/")} kg`);
  }
  return parts.join(" · ");
}

/** Lê as séries enviadas pelo formulário (JSON): no máximo 12, repetições curtas e cargas válidas. */
export function parseSchemeInput(raw: unknown): SetSchemeEntry[] | null {
  let value: unknown = raw;
  if (typeof raw === "string") {
    if (!raw.trim()) return null;
    try {
      value = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!Array.isArray(value) || value.length === 0) return null;
  const scheme = value.slice(0, MAX_SETS).map((entry) => {
    const e = (entry ?? {}) as { reps?: unknown; loadKg?: unknown };
    return { reps: cleanReps(e.reps), loadKg: cleanLoad(e.loadKg) };
  });
  if (scheme.some((s) => !s.reps)) return null;
  return scheme;
}

/** Mesma carga em todas as séries, ou mesmas repetições: usado nos atalhos do formulário. */
export function fillScheme(count: number, reps: string, loadKg: number | null, base: SetSchemeEntry[] = []): SetSchemeEntry[] {
  const n = Math.min(MAX_SETS, Math.max(1, Math.round(count)));
  return Array.from({ length: n }, (_, i) => base[i] ?? { reps, loadKg });
}
