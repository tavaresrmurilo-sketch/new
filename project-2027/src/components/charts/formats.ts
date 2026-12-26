import { formatDateShort, formatDayMonth } from "@/lib/dates";
import { decimalText } from "@/lib/number";

/**
 * Formatos serializáveis: páginas do servidor não podem passar funções para componentes
 * de cliente, então os gráficos recebem o nome do formato.
 */
export type ValueFormat = "int" | "decimal" | "compact" | "kg" | "kgCompact" | "hours" | "score" | "percent";
export type LabelFormat = "raw" | "dateShort" | "dayMonth";

const nf1 = (v: number) => decimalText(v, 1);

export function formatValue(v: number, format: ValueFormat = "int"): string {
  switch (format) {
    case "int":
      return Math.round(v).toLocaleString("pt-BR");
    case "decimal":
    case "kg":
      return nf1(v);
    case "compact":
      return Math.abs(v) >= 10_000 ? `${nf1(v / 1000)} mil` : Math.round(v).toLocaleString("pt-BR");
    case "kgCompact":
      return Math.abs(v) >= 1000 ? `${nf1(v / 1000)} t` : Math.round(v).toLocaleString("pt-BR");
    case "hours": {
      const h = Math.floor(v);
      const m = Math.round((v - h) * 60);
      if (m === 60) return `${h + 1}h`;
      return m ? `${h}h${String(m).padStart(2, "0")}` : `${h}h`;
    }
    case "score":
      return v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    case "percent":
      return `${Math.round(v)}%`;
  }
}

export function formatLabel(v: string, format: LabelFormat = "raw"): string {
  if (format === "raw" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
  return format === "dateShort" ? formatDateShort(v) : formatDayMonth(v);
}

/** Unidade dos valores: um texto ("kg") ou o singular e o plural ("treino", "treinos"). */
export type Unit = string | [one: string, many: string];

export function withUnit(v: number, format: ValueFormat, unit?: Unit): string {
  const text = formatValue(v, format);
  if (!unit) return text;
  return `${text} ${typeof unit === "string" ? unit.trim() : Math.abs(v) === 1 ? unit[0] : unit[1]}`;
}
