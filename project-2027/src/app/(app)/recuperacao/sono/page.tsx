import { Moon, Plus, Trash2 } from "lucide-react";
import type { Metadata } from "next";
import { BarSeries } from "@/components/charts/bar-series";
import { StatTile } from "@/components/charts/stat-tile";
import { SleepForm } from "@/components/features/sleep-form";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ConfirmButton } from "@/components/ui/confirm-button";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader, SectionTitle } from "@/components/ui/page-header";
import { SheetButton } from "@/components/ui/sheet";
import { getContext } from "@/lib/context";
import { getSleepLogs } from "@/lib/data/recovery";
import { addDays, eachDay, formatDateShort, formatDuration, minutesToTime, timeToMinutes, weekdayLong, weekdayOf, weekdayShort } from "@/lib/dates";
import { TEEN_SLEEP_MAX_HOURS, TEEN_SLEEP_MIN_HOURS } from "@/lib/recovery/readiness";
import { deleteSleep } from "../actions";
import { RecNav } from "../_components/rec-nav";

export const metadata: Metadata = { title: "Sono" };

/** Minutos desde as 18h, para comparar horários de dormir que cruzam a meia-noite. */
function bedtimeOffset(time: string): number {
  return (timeToMinutes(time) - 18 * 60 + 24 * 60) % (24 * 60);
}

function avg(values: number[]): number | null {
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
}

function stdDev(values: number[]): number | null {
  const m = avg(values);
  if (m === null || values.length < 3) return null;
  return Math.sqrt(values.reduce((a, v) => a + (v - m) ** 2, 0) / values.length);
}

const inRange = (min: number) => min >= TEEN_SLEEP_MIN_HOURS * 60 && min <= TEEN_SLEEP_MAX_HOURS * 60;

export default async function SleepPage() {
  const { user, profile, today } = await getContext();
  const logs = await getSleepLogs(user.id, addDays(today, -59), today);
  const byDate = new Map(logs.map((l) => [l.date, l]));
  const last7 = logs.filter((l) => l.date > addDays(today, -7));
  const prev7 = logs.filter((l) => l.date <= addDays(today, -7) && l.date > addDays(today, -14));
  const last14 = logs.filter((l) => l.date > addDays(today, -14));
  const avg7 = avg(last7.map((l) => l.durationMin));
  const avgPrev7 = avg(prev7.map((l) => l.durationMin));
  const quality7 = avg(last7.map((l) => l.quality));
  const bedOffsets = last14.map((l) => bedtimeOffset(l.bedtime));
  const bedAvg = avg(bedOffsets);
  const bedSpread = stdDev(bedOffsets);

  const chartDays = eachDay(addDays(today, -13), today);
  const chartData = chartDays.map((d) => ({
    label: d === today ? "Hoje" : weekdayShort(weekdayOf(d)),
    value: byDate.has(d) ? Math.round(((byDate.get(d)?.durationMin ?? 0) / 60) * 10) / 10 : null,
    full: `${weekdayLong(weekdayOf(d))}, ${formatDateShort(d)}`,
    emphasis: d === today,
  }));
  const recent = [...logs].reverse().slice(0, 30);

  return (
    <div>
      <PageHeader
        eyebrow="Recuperação"
        title="Sono"
        subtitle={`A referência para adolescentes é de ${TEEN_SLEEP_MIN_HOURS} a ${TEEN_SLEEP_MAX_HOURS} horas por noite. Dormir bem melhora força, coordenação e concentração nos saltos.`}
        actions={
          <SheetButton title="Como foi sua noite?" label="Registrar" icon={<Plus className="size-4" />}>
            <SleepForm date={today} maxDate={today} defaults={byDate.get(today) ? { bedtime: byDate.get(today)?.bedtime, wakeTime: byDate.get(today)?.wakeTime, quality: byDate.get(today)?.quality, notes: byDate.get(today)?.notes } : { bedtime: profile.sleepTime, wakeTime: profile.wakeTime }} />
          </SheetButton>
        }
      />
      <RecNav />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile
          label="Média (7 noites)"
          value={avg7 !== null ? formatDuration(Math.round(avg7)) : "—"}
          delta={avg7 !== null && avgPrev7 !== null ? { value: Math.round(avg7 - avgPrev7), label: "vs. 7 noites anteriores", format: (v) => `${Math.abs(v)} min` } : null}
          hint={`${last7.length} de 7 noites registradas`}
        />
        <StatTile label="Na faixa de 8–10 h" value={last14.filter((l) => inRange(l.durationMin)).length} unit={`/ ${last14.length}`} hint="últimas 14 noites registradas" />
        <StatTile label="Horário médio de dormir" value={bedAvg !== null ? minutesToTime(Math.round(bedAvg + 18 * 60) % (24 * 60)) : "—"} hint={bedSpread !== null ? `varia ±${Math.round(bedSpread)} min` : `planejado ${profile.sleepTime}`} />
        <StatTile label="Qualidade média" value={quality7 !== null ? quality7.toLocaleString("pt-BR", { maximumFractionDigits: 1 }) : "—"} unit={quality7 !== null ? "/5" : undefined} hint="últimas 7 noites" />
      </div>

      <Card className="mt-4">
        <CardHeader label="Últimas 2 semanas" title="Horas por noite" action={<Badge tone="accent">Referência {TEEN_SLEEP_MIN_HOURS}–{TEEN_SLEEP_MAX_HOURS} h</Badge>} />
        <CardBody>
          {last14.length === 0 ? (
            <p className="text-sm text-muted">Registre suas noites para ver o gráfico. Cada barra é a noite que terminou naquela manhã.</p>
          ) : (
            <BarSeries data={chartData} band={{ from: TEEN_SLEEP_MIN_HOURS, to: TEEN_SLEEP_MAX_HOURS, label: `Referência para adolescentes (${TEEN_SLEEP_MIN_HOURS} a ${TEEN_SLEEP_MAX_HOURS} h)` }} format="hours" yDomain={[0, 12]} emphasisMode tableCaption="Horas de sono por noite" />
          )}
        </CardBody>
      </Card>

      {bedSpread !== null && bedSpread > 45 && (
        <p className="mt-4 rounded-2xl border border-warn/30 bg-warn/5 px-4 py-3 text-sm leading-relaxed text-fg/90">
          Seu horário de dormir variou cerca de ±{Math.round(bedSpread)} minutos nas últimas duas semanas. Horários regulares (inclusive nas férias) ajudam a dormir mais rápido e acordar mais disposto.
        </p>
      )}

      <SectionTitle>Registros</SectionTitle>
      {recent.length === 0 ? (
        <Card>
          <EmptyState icon={<Moon />} title="Nenhuma noite registrada" description="Registre ao acordar: horário em que dormiu, em que acordou e como se sentiu." />
        </Card>
      ) : (
        <Card className="divide-y divide-line">
          {recent.map((l) => (
            <div key={l.id} className="flex items-center gap-4 px-4 py-3">
              <div className="w-20 shrink-0">
                <p className="text-sm font-semibold capitalize text-fg">{weekdayShort(weekdayOf(l.date))}</p>
                <p className="text-[11px] text-dim">{formatDateShort(l.date)}</p>
              </div>
              <div className="min-w-0 flex-1">
                <p className="num text-xl font-bold leading-none text-fg">{formatDuration(l.durationMin)}</p>
                <p className="mt-1 truncate text-xs text-muted">
                  {l.bedtime} → {l.wakeTime} · qualidade {l.quality}/5{l.notes ? ` · ${l.notes}` : ""}
                </p>
              </div>
              <Badge tone={inRange(l.durationMin) ? "ok" : l.durationMin < TEEN_SLEEP_MIN_HOURS * 60 ? "warn" : "neutral"}>{inRange(l.durationMin) ? "Na faixa" : l.durationMin < TEEN_SLEEP_MIN_HOURS * 60 ? "Pouco" : "Acima de 10 h"}</Badge>
              <ConfirmButton action={deleteSleep.bind(null, l.id)} size="icon-sm" confirmLabel="Excluir?" ariaLabel={`Excluir sono de ${formatDateShort(l.date)}`}>
                <Trash2 className="size-4" />
              </ConfirmButton>
            </div>
          ))}
        </Card>
      )}

      <SectionTitle>Dicas para dormir melhor</SectionTitle>
      <ul className="grid gap-3 md:grid-cols-2">
        {[
          ["Telas longe na última hora", "A luz do celular atrasa o sono. Deixe-o carregando fora da cama."],
          ["Mesmo horário todo dia", "Inclusive nas férias e fins de semana: o corpo aprende a hora de dormir."],
          ["Jantar e ceia leves", "Uma ceia leve ajuda; refeições muito pesadas tarde atrapalham."],
          ["Cafeína só cedo", "Evite café, chá-preto, mate e refrigerante de cola à tarde e à noite."],
        ].map(([title, text]) => (
          <li key={title} className="rounded-card border border-line bg-surface p-4">
            <p className="text-sm font-semibold text-fg">{title}</p>
            <p className="mt-1 text-sm leading-relaxed text-muted">{text}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
