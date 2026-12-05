import { ChevronRight, Clock, StretchHorizontal, Trash2 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { StatTile } from "@/components/charts/stat-tile";
import { Card } from "@/components/ui/card";
import { ConfirmButton } from "@/components/ui/confirm-button";
import { PageHeader, SectionTitle } from "@/components/ui/page-header";
import { getContext } from "@/lib/context";
import { getMobilityLogs } from "@/lib/data/recovery";
import { addDays, formatDateShort, relativeDayLabel, startOfWeek } from "@/lib/dates";
import { findRoutine, MOBILITY_ROUTINES, routineDurationMin } from "@/lib/recovery/mobility";
import { deleteMobilityLog } from "../actions";
import { RecNav } from "../_components/rec-nav";

export const metadata: Metadata = { title: "Mobilidade" };

export default async function MobilityPage() {
  const { user, today } = await getContext();
  const logs = await getMobilityLogs(user.id, addDays(today, -59), today);
  const weekStart = startOfWeek(today);
  const thisWeek = logs.filter((l) => l.date >= weekStart);
  const last30 = logs.filter((l) => l.date > addDays(today, -30));
  const lastBySlug = new Map<string, string>();
  for (const l of logs) if (!lastBySlug.has(l.routineSlug)) lastBySlug.set(l.routineSlug, l.date);

  return (
    <div>
      <PageHeader
        eyebrow="Recuperação"
        title="Mobilidade"
        subtitle="Rotinas guiadas com cronômetro para preparar o corpo antes da academia e ajudar na recuperação. Movimentos suaves: se doer, pare."
      />
      <RecNav />

      <div className="grid grid-cols-3 gap-3">
        <StatTile label="Nesta semana" value={thisWeek.reduce((s, l) => s + l.durationMin, 0)} unit="min" hint={`${thisWeek.length} ${thisWeek.length === 1 ? "rotina" : "rotinas"}`} />
        <StatTile label="Últimos 30 dias" value={last30.length} unit={last30.length === 1 ? "rotina" : "rotinas"} />
        <StatTile label="Total (30 dias)" value={last30.reduce((s, l) => s + l.durationMin, 0)} unit="min" />
      </div>

      <SectionTitle>Rotinas</SectionTitle>
      <ul className="grid gap-3 md:grid-cols-2">
        {MOBILITY_ROUTINES.map((r) => {
          const last = lastBySlug.get(r.slug);
          return (
            <li key={r.slug}>
              <Link href={`/recuperacao/mobilidade/${r.slug}`} className="group flex h-full items-start gap-4 rounded-card border border-line bg-surface p-4 transition-colors hover:border-accent-line">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-accent-soft text-accent-bright">
                  <StretchHorizontal className="size-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[15px] font-semibold leading-snug text-fg">{r.name}</p>
                  <p className="mt-0.5 text-xs text-muted">{r.when}</p>
                  <p className="mt-2 text-[13px] leading-relaxed text-muted">{r.focus}</p>
                  <p className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-dim">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="size-3" /> {routineDurationMin(r)} min
                    </span>
                    <span>{r.steps.length} exercícios</span>
                    {last && <span className="text-ok">Última vez: {relativeDayLabel(last, today).toLowerCase()}</span>}
                  </p>
                </div>
                <ChevronRight className="mt-1 size-4 shrink-0 text-dim transition-transform group-hover:translate-x-0.5" />
              </Link>
            </li>
          );
        })}
      </ul>

      {logs.length > 0 && (
        <>
          <SectionTitle>Histórico</SectionTitle>
          <Card className="divide-y divide-line">
            {logs.slice(0, 20).map((l) => (
              <div key={l.id} className="flex items-center gap-4 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-fg">{findRoutine(l.routineSlug)?.name ?? l.routineSlug}</p>
                  <p className="text-xs text-muted">
                    {relativeDayLabel(l.date, today)} · {formatDateShort(l.date)}
                  </p>
                </div>
                <span className="num text-lg font-bold text-fg">{l.durationMin} min</span>
                <ConfirmButton action={deleteMobilityLog.bind(null, l.id)} size="icon-sm" confirmLabel="Excluir?" ariaLabel="Excluir registro de mobilidade">
                  <Trash2 className="size-4" />
                </ConfirmButton>
              </div>
            ))}
          </Card>
        </>
      )}

      <p className="mt-6 text-xs leading-relaxed text-dim">
        As rotinas são gerais e não substituem a orientação do técnico, do preparador físico ou do fisioterapeuta. Com dor, lesão ou desconforto persistente, procure um profissional.
      </p>
    </div>
  );
}
