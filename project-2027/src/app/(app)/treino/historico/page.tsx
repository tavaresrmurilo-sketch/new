import { ChevronLeft, ChevronRight, PartyPopper, Trophy } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { StatTile } from "@/components/charts/stat-tile";
import { buttonClasses } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmButton } from "@/components/ui/confirm-button";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { getContext } from "@/lib/context";
import { getHistory, getPlansWithItems, getRecentSessions, getSessionDetail } from "@/lib/data/training";
import { addMonths, capitalize, endOfMonth, formatDateShort, formatMonthYear, startOfMonth, weekdayShort, weekdayOf } from "@/lib/dates";
import { formatSeconds, isTimedSet } from "@/lib/training/completion";
import { formatKg } from "@/lib/training/progress";
import { formatRecord, parseStoredRecords, RECORD_LABEL } from "@/lib/training/records";
import { isUuid } from "@/lib/validation";
import { deleteSession } from "../actions";
import { planColor } from "../_components/plan-color";
import { TreinoNav } from "../_components/treino-nav";

export const metadata: Metadata = { title: "Histórico de treinos" };

/** Duração calculada ao concluir; para treinos antigos (sem ela), do início à conclusão. */
function sessionMinutes(s: { durationSec: number | null; startedAt: Date; finishedAt: Date | null }): number | null {
  if (s.durationSec) return Math.max(1, Math.round(s.durationSec / 60));
  if (!s.finishedAt) return null;
  const m = Math.round((s.finishedAt.getTime() - s.startedAt.getTime()) / 60000);
  return m > 0 && m < 600 ? m : null;
}

export default async function HistoryPage({ searchParams }: PageProps<"/treino/historico">) {
  const sp = await searchParams;
  const { user, today } = await getContext();
  const monthParam = typeof sp.m === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.m) ? `${sp.m}-01` : today;
  const start = startOfMonth(monthParam);
  const end = endOfMonth(monthParam);
  const concluded = typeof sp.concluido === "string" && isUuid(sp.concluido) ? sp.concluido : null;

  const [sessions, plans, justDone, recent] = await Promise.all([
    getHistory(user.id, start, end),
    getPlansWithItems(user.id),
    concluded ? getSessionDetail(user.id, concluded) : Promise.resolve(null),
    concluded ? getRecentSessions(user.id, 40) : Promise.resolve([]),
  ]);

  const colorOf = (planId: string | null) => planColor(plans.find((p) => p.id === planId)?.color ?? "blue");
  const totalSets = sessions.reduce((a, s) => a + s.summary.completedSets, 0);
  const totalVolume = sessions.reduce((a, s) => a + s.summary.volumeKg, 0);
  const efforts = sessions.map((s) => s.perceivedEffort).filter((e): e is number => e !== null);
  const avgEffort = efforts.length ? efforts.reduce((a, b) => a + b, 0) / efforts.length : null;
  const prevMonth = addMonths(start, -1).slice(0, 7);
  const nextMonth = addMonths(start, 1).slice(0, 7);
  const isCurrentMonth = start === startOfMonth(today);

  // Comparação do treino recém-concluído com o anterior da mesma ficha.
  let comparison: { volumeDelta: number; previousDate: string } | null = null;
  if (justDone && justDone.status === "concluida" && justDone.planId) {
    const previous = recent.find((s) => s.id !== justDone.id && s.planId === justDone.planId && s.startedAt < justDone.startedAt);
    if (previous && previous.summary.volumeKg > 0 && justDone.summary.volumeKg > 0) {
      comparison = { volumeDelta: (justDone.summary.volumeKg - previous.summary.volumeKg) / previous.summary.volumeKg, previousDate: previous.date };
    }
  }

  return (
    <div>
      <PageHeader eyebrow="Treino" title="Histórico" subtitle="Todos os treinos que você registrou, mês a mês." />
      <TreinoNav />

      {justDone && justDone.status === "concluida" && (
        <div className="mb-5 overflow-hidden rounded-card border border-accent-line bg-[linear-gradient(135deg,rgb(16_185_129/0.18),rgb(34_211_238/0.04))] p-5">
          <p className="label-caps flex items-center gap-2 text-accent-bright">
            <PartyPopper className="size-4" /> Treino salvo
          </p>
          <p className="num mt-1 text-[26px] font-bold uppercase leading-tight text-fg">{justDone.planName}</p>
          <p className="mt-1 text-sm text-muted">
            {justDone.summary.completedSets} {justDone.summary.completedSets === 1 ? "série" : "séries"} · {justDone.summary.exercises}{" "}
            {justDone.summary.exercises === 1 ? "exercício" : "exercícios"}
            {justDone.summary.volumeKg > 0 ? ` · ${justDone.summary.volumeKg.toLocaleString("pt-BR")} kg de volume` : ""}
            {sessionMinutes(justDone) ? ` · ${sessionMinutes(justDone)} min` : ""}
          </p>
          {parseStoredRecords(justDone.records).length > 0 && (
            <ul className="mt-3 space-y-1.5" aria-label="Recordes pessoais neste treino">
              {parseStoredRecords(justDone.records).map((r) => (
                <li key={`${r.exerciseId}-${r.kind}`} className="flex items-start gap-2 text-sm text-fg">
                  <Trophy className="mt-0.5 size-4 shrink-0 text-gold" aria-hidden />
                  <span>
                    <span className="font-semibold">Recorde pessoal · {r.name}</span>
                    <span className="text-muted"> — {RECORD_LABEL[r.kind].toLowerCase()}: {formatRecord(r)}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
          {comparison && Math.round(comparison.volumeDelta * 100) === 0 && (
            <p className="mt-3 text-sm text-fg">Mesmo volume do treino de {formatDateShort(comparison.previousDate)}. Consistência também é evolução.</p>
          )}
          {comparison && Math.round(comparison.volumeDelta * 100) !== 0 && (
            <p className="mt-3 text-sm text-fg">
              Volume {comparison.volumeDelta > 0 ? "maior" : "menor"} que no treino de {formatDateShort(comparison.previousDate)}:{" "}
              <span className={comparison.volumeDelta > 0 ? "font-semibold text-ok" : "font-semibold text-muted"}>
                {comparison.volumeDelta > 0 ? "+" : ""}
                {(comparison.volumeDelta * 100).toLocaleString("pt-BR", { maximumFractionDigits: 0 })}%
              </span>
              . Progrida aos poucos, sempre com técnica.
            </p>
          )}
          <p className="mt-3 text-xs text-muted">Agora: hidratação, uma boa refeição pós-treino e sono de qualidade.</p>
        </div>
      )}

      <div className="mb-4 flex items-center justify-between gap-3">
        <Link href={`/treino/historico?m=${prevMonth}`} className={buttonClasses("secondary", "icon")} aria-label="Mês anterior">
          <ChevronLeft className="size-4" />
        </Link>
        <h2 className="num text-xl font-bold uppercase tracking-wide text-fg">{capitalize(formatMonthYear(start))}</h2>
        {isCurrentMonth ? (
          <span className="size-11" aria-hidden />
        ) : (
          <Link href={`/treino/historico?m=${nextMonth}`} className={buttonClasses("secondary", "icon")} aria-label="Próximo mês">
            <ChevronRight className="size-4" />
          </Link>
        )}
      </div>

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Treinos no mês" value={sessions.length} />
        <StatTile label="Séries feitas" value={totalSets} />
        <StatTile label="Volume total" value={totalVolume > 0 ? totalVolume.toLocaleString("pt-BR") : "—"} unit={totalVolume > 0 ? "kg" : undefined} />
        <StatTile label="Esforço médio" value={avgEffort !== null ? avgEffort.toLocaleString("pt-BR", { maximumFractionDigits: 1 }) : "—"} unit={avgEffort !== null ? "/10" : undefined} />
      </div>

      {sessions.length === 0 ? (
        <Card>
          <EmptyState title="Nenhum treino neste mês" description="Os treinos concluídos aparecem aqui com séries, cargas e esforço percebido." />
        </Card>
      ) : (
        <ul className="space-y-3">
          {sessions.map((s) => {
            const minutes = sessionMinutes(s);
            const records = parseStoredRecords(s.records);
            return (
              <li key={s.id} id={s.id}>
                <Card className="p-4 sm:p-5">
                  <div className="flex items-start gap-3">
                    <div className="flex w-12 shrink-0 flex-col items-center rounded-2xl border border-line bg-surface-2 py-1.5">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-dim">{weekdayShort(weekdayOf(s.date))}</span>
                      <span className="num text-xl font-bold leading-none text-fg">{s.date.slice(8, 10)}</span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-2 text-[16px] font-semibold text-fg">
                        <span className="size-2 shrink-0 rounded-full" style={{ background: colorOf(s.planId) }} />
                        <Link href={`/treino/resumo/${s.id}`} className="-my-2 truncate py-2 hover:underline">
                          {s.planName}
                        </Link>
                      </p>
                      <p className="mt-0.5 text-xs text-muted">
                        {minutes ? `${minutes} min · ` : ""}
                        {s.summary.completedSets} {s.summary.completedSets === 1 ? "série" : "séries"}
                        {s.summary.volumeKg > 0 ? ` · ${s.summary.volumeKg.toLocaleString("pt-BR")} kg` : ""}
                        {s.perceivedEffort ? ` · esforço ${s.perceivedEffort}/10` : ""}
                      </p>
                      {records.length > 0 && (
                        <p className="mt-1.5 flex flex-wrap gap-1.5">
                          {records.map((r) => (
                            <span key={`${r.exerciseId}-${r.kind}`} className="inline-flex items-center gap-1 rounded-full bg-gold/15 px-2.5 py-1 text-[11px] font-semibold text-gold" title={`${RECORD_LABEL[r.kind]}: ${formatRecord(r)}`}>
                              <Trophy className="size-3" aria-hidden /> {r.name}: {formatRecord(r).replace(/ \(antes.*\)$/, "")}
                            </span>
                          ))}
                        </p>
                      )}
                    </div>
                    <ConfirmButton action={deleteSession.bind(null, s.id)} confirmLabel="Excluir?" ariaLabel={`Excluir treino ${s.planName} de ${formatDateShort(s.date)}`}>
                      Excluir
                    </ConfirmButton>
                  </div>
                  {s.notes && <p className="mt-3 whitespace-pre-line rounded-xl bg-surface-2 px-3 py-2 text-[13px] leading-relaxed text-muted">{s.notes}</p>}
                  {s.exercises.length > 0 && (
                    <details className="group mt-3">
                      <summary className="cursor-pointer list-none text-[13px] font-semibold text-accent-bright marker:hidden">
                        <span className="group-open:hidden">Ver séries</span>
                        <span className="hidden group-open:inline">Ocultar séries</span>
                      </summary>
                      <ul className="mt-3 divide-y divide-line rounded-2xl border border-line">
                        {s.exercises.map((ex, i) => (
                          <li key={`${ex.exerciseId}-${i}`} className="px-4 py-3">
                            <p className="text-sm font-medium text-fg">{ex.name}</p>
                            <p className="num mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[15px] text-muted">
                              {ex.sets.map((set) => (
                                <span key={set.setNumber} className="tabular-nums">
                                  {isTimedSet(ex.measure, set)
                                    ? formatSeconds(set.durationSec)
                                    : `${set.loadKg ? formatKg(set.loadKg).replace(" kg", "") : "PC"} × ${set.reps ?? "—"}`}
                                </span>
                              ))}
                            </p>
                          </li>
                        ))}
                      </ul>
                      <p className="mt-2 text-[11px] text-dim">PC = peso corporal (sem carga registrada).</p>
                    </details>
                  )}
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
