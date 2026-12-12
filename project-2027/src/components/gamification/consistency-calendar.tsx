import { addDays, eachDay, formatDateShort, startOfWeek, weekdayShort } from "@/lib/dates";
import { dayIntensity, type DayFacts } from "@/lib/gamification/engine";

/** Escala de uma só cor (do fundo ao acento): mais forte = mais cuidados registrados no dia. */
const LEVEL_STYLE = [
  { background: "var(--color-surface-3)" },
  { background: "rgb(20 190 200 / 0.28)" },
  { background: "rgb(20 190 200 / 0.48)" },
  { background: "rgb(20 190 200 / 0.72)" },
  { background: "var(--color-accent-bright)" },
] as const;

const LABEL = ["nada registrado", "1 cuidado", "2 cuidados", "3 cuidados", "4 cuidados"];

function describe(d: DayFacts | undefined): string {
  if (!d) return "nada registrado";
  const parts = [d.workout ? "treino" : d.mobility ? "mobilidade" : d.rest ? "descanso" : null, d.water ? "água na meta" : null, d.habits > 0 ? "hábitos" : null, d.checkin ? "check-in" : d.sleepLogged ? "sono" : null].filter(Boolean);
  return parts.length ? parts.join(", ") : "nada registrado";
}

/**
 * Calendário de constância das últimas 12 semanas (uma coluna por semana, de segunda a domingo).
 * Conta movimento ou descanso, água, hábitos e check-in/sono — descanso também conta.
 */
export function ConsistencyCalendar({ days, start, today }: { days: ReadonlyMap<string, DayFacts>; start: string; today: string }) {
  const first = startOfWeek(start);
  const weeks: string[][] = [];
  for (let ws = first; ws <= today; ws = addDays(ws, 7)) weeks.push(eachDay(ws, addDays(ws, 6)));
  const active = eachDay(start, today).filter((d) => dayIntensity(days.get(d)) > 0).length;
  const cell = 14;
  const gap = 3;
  const left = 22;
  const width = left + weeks.length * (cell + gap);
  const height = 7 * (cell + gap);
  return (
    <figure>
      <div className="overflow-x-auto">
        <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full min-w-[300px] max-w-[560px]" role="img" aria-label={`Calendário de constância: ${active} de ${eachDay(start, today).length} dias com algum cuidado registrado nas últimas 12 semanas.`}>
          {[0, 2, 4].map((row) => (
            <text key={row} x={0} y={row * (cell + gap) + cell - 3} className="fill-[var(--color-dim)] text-[8px]">
              {weekdayShort((row + 1) % 7).slice(0, 3)}
            </text>
          ))}
          {weeks.map((week, w) =>
            week.map((d, r) => {
              if (d > today || d < start) return null;
              const level = dayIntensity(days.get(d));
              return (
                <rect key={d} x={left + w * (cell + gap)} y={r * (cell + gap)} width={cell} height={cell} rx={3.5} style={LEVEL_STYLE[level]}>
                  <title>{`${formatDateShort(d)}: ${describe(days.get(d))}`}</title>
                </rect>
              );
            }),
          )}
        </svg>
      </div>
      <figcaption className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-dim">
        <span>{active} dias com cuidado registrado</span>
        <span className="flex items-center gap-1" aria-hidden>
          menos
          {LEVEL_STYLE.map((style, i) => (
            <span key={i} className="inline-block size-2.5 rounded-[3px]" style={style} />
          ))}
          mais
        </span>
        <span className="sr-only">Escala: {LABEL.join(", ")}.</span>
      </figcaption>
    </figure>
  );
}
