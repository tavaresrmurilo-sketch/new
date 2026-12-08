"use client";

type Entry = { name?: string | number; value?: number | string | null | Array<number | string>; color?: string; dataKey?: string | number };

/** Tooltip: o valor vem primeiro (forte), o nome da série depois, com marca de linha na cor da série. */
export function ChartTooltip({
  active,
  payload,
  label,
  format,
  labelFormat,
  showKeys = true,
}: {
  active?: boolean;
  payload?: Entry[];
  label?: string | number;
  format: (value: number) => string;
  labelFormat?: (label: string) => string;
  showKeys?: boolean;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const rows = payload.filter((p) => typeof p.value === "number");
  if (rows.length === 0) return null;
  return (
    <div className="min-w-[140px] rounded-xl border border-line-strong bg-surface-2/95 px-3 py-2.5 shadow-xl backdrop-blur">
      <p className="mb-1.5 text-[11px] font-medium text-muted">{labelFormat ? labelFormat(String(label)) : label}</p>
      <ul className="space-y-1">
        {rows.map((p) => (
          <li key={String(p.dataKey)} className="flex items-center gap-2">
            {showKeys && <span className="h-0.5 w-3 rounded-full" style={{ background: p.color }} aria-hidden />}
            <span className="num text-[15px] font-bold text-fg">{format(p.value as number)}</span>
            {showKeys && rows.length > 1 && <span className="text-xs text-muted">{p.name}</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}
