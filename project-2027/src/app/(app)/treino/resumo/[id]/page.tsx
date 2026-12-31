import { Clock3, Flame, Layers3, Trophy } from "lucide-react";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { ShareButton } from "@/components/gamification/share-button";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { LinkButton } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/field";
import Link from "@/components/ui/link";
import { SheetButton } from "@/components/ui/sheet";
import { CalendarIcon, DumbbellIcon } from "@/components/ui/symbols";
import { APP_NAME } from "@/lib/brand";
import { getContext } from "@/lib/context";
import { cn } from "@/lib/cn";
import { getPreviousPlanSession, getRecentExerciseSessions, getSessionDetail } from "@/lib/data/training";
import { formatDateLong, formatDateShort, formatDuration } from "@/lib/dates";
import { plural } from "@/lib/plural";
import { isTimedSet } from "@/lib/training/completion";
import { compareWithLast, setsText, type DoneSet } from "@/lib/training/live";
import { formatRecord, parseStoredRecords } from "@/lib/training/records";
import { MAX_SESSION_SEC } from "@/lib/training/session-clock";
import { isUuid } from "@/lib/validation";
import { correctSessionDuration } from "../../actions";
import { SummaryHero } from "./summary-hero";

export const metadata: Metadata = { title: "Resumo do treino" };

const RECORD_LABEL: Record<string, string> = { carga: "Maior carga", repeticoes: "Mais repetições", tempo: "Maior tempo" };

/** Este treino e o anterior da mesma ficha, pelo volume (ou pelas séries, quando não há carga). */
function comparedToPlan(current: number, previous: { date: string; summary: { volumeKg: number; completedSets: number } }): string {
  const when = formatDateLong(previous.date).toLowerCase();
  const before = previous.summary.volumeKg;
  if (before <= 0 || current <= 0) return `Na última vez desta ficha (${when}): ${plural(previous.summary.completedSets, "série", "séries")}.`;
  const pct = Math.round(((current - before) / before) * 100);
  return pct === 0 ? `Mesmo volume da última vez desta ficha (${when}).` : `Volume ${Math.abs(pct)}% ${pct > 0 ? "maior" : "menor"} que na última vez desta ficha (${when}).`;
}

const setsOr = (sets: readonly DoneSet[], timed: boolean) => setsText(sets, timed) || `${sets.length} ${sets.length === 1 ? "série feita" : "séries feitas"}`;

export default async function SessionSummaryPage({ params }: PageProps<"/treino/resumo/[id]">) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const { user, ageGroup } = await getContext();
  const session = await getSessionDetail(user.id, id);
  if (!session) notFound();
  if (session.status === "em_andamento") redirect(`/treino/sessao/${session.id}`);

  const done = session.sets.filter((s) => s.completed);
  const [previous, lastTimes] = await Promise.all([
    session.planId ? getPreviousPlanSession(user.id, session.planId, session.startedAt) : null,
    getRecentExerciseSessions(user.id, [...new Set(done.map((s) => s.exerciseId))], 1, session.startedAt),
  ]);
  const records = parseStoredRecords(session.records);
  const minutes = Math.max(1, Math.round((session.durationSec ?? 0) / 60));
  const groups: Array<{ key: string; exerciseId: string; name: string; measure: string; sets: typeof done }> = [];
  for (const s of done) {
    const key = `${s.position}:${s.exerciseId}`;
    let group = groups.find((g) => g.key === key);
    if (!group) {
      group = { key, exerciseId: s.exerciseId, name: s.exercise.name, measure: s.exercise.measure, sets: [] };
      groups.push(group);
    }
    group.sets.push(s);
  }
  const { summary } = session;
  const shareText = [
    `Treino concluído no ${APP_NAME}: ${session.planName}`,
    `${formatDuration(minutes)} · ${plural(summary.completedSets, "série", "séries")} · ${plural(summary.exercises, "exercício", "exercícios")}${summary.volumeKg > 0 ? ` · ${summary.volumeKg.toLocaleString("pt-BR")} kg de volume` : ""}`,
    records.length > 0 ? `${records.length} ${records.length === 1 ? "recorde pessoal" : "recordes pessoais"}!` : "",
  ]
    .filter(Boolean)
    .join("\n");

  return (
    // No computador, o cartão começa abaixo do eletrocardiograma do canto.
    <div className="mx-auto max-w-3xl lg:pt-14">
      <SummaryHero planName={session.planName} records={records.length} />

      <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat icon={<Clock3 className="size-4" />} label="Duração" value={formatDuration(minutes)} />
        <Stat icon={<Layers3 className="size-4" />} label="Séries" value={String(summary.completedSets)} />
        <Stat icon={<DumbbellIcon className="size-4" />} label="Exercícios" value={String(summary.exercises)} />
        <Stat icon={<Flame className="size-4" />} label="Volume" value={summary.volumeKg > 0 ? `${summary.volumeKg.toLocaleString("pt-BR")} kg` : "—"} />
      </div>

      <p className="mt-3 flex items-center gap-2 text-sm text-muted">
        <CalendarIcon className="size-4 text-dim" aria-hidden />
        {formatDateLong(session.date)}
        {session.perceivedEffort ? ` · esforço ${session.perceivedEffort}/10` : ""}
      </p>

      {previous && <p className="mt-2 text-sm text-muted">{comparedToPlan(summary.volumeKg, previous)}</p>}

      {records.length > 0 && (
        <Card className="mt-5">
          <CardHeader label="Recordes pessoais" icon={<Trophy className="size-3.5" />} title={records.length === 1 ? "1 recorde neste treino" : `${records.length} recordes neste treino`} />
          <CardBody className="pt-3">
            <ul className="space-y-2">
              {records.map((r, i) => (
                <li key={`${r.exerciseId}-${r.kind}-${i}`} className="flex items-start gap-3 rounded-2xl bg-warn-soft px-3 py-2.5">
                  <Trophy className="mt-0.5 size-4 shrink-0 text-warn" aria-hidden />
                  <span className="text-sm text-fg">
                    <span className="font-semibold">{r.name}</span> · {RECORD_LABEL[r.kind] ?? "Recorde"}: {formatRecord(r)}
                  </span>
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
      )}

      <Card className="mt-5">
        <CardHeader label="Exercícios" icon={<DumbbellIcon className="size-3.5" />} title="O que você fez" />
        <CardBody className="pt-3">
          {groups.length === 0 ? (
            <p className="text-sm text-muted">Nenhuma série registrada.</p>
          ) : (
            <ul className="divide-y divide-line">
              {groups.map((g, i) => {
                const timed = g.sets.some((s) => isTimedSet(g.measure, s));
                // Exercício repetido no treino: a comparação (com todas as séries dele) aparece uma vez.
                const last = groups.findIndex((x) => x.exerciseId === g.exerciseId) === i ? lastTimes.get(g.exerciseId)?.[0] : undefined;
                const change = last ? compareWithLast(done.filter((s) => s.exerciseId === g.exerciseId), last.sets, timed) : null;
                return (
                  <li key={g.key} className="py-3">
                    <div className="flex items-start justify-between gap-3">
                      <p className="text-[15px] font-semibold text-fg">{g.name}</p>
                      {change && (
                        // Menor de 18 anos: sem destaque para "mais carga".
                        <span className={cn("num shrink-0 rounded-xl px-2.5 py-0.5 text-xs font-semibold", change.kind === "mais" && ageGroup !== "adolescente" ? "bg-ok-soft text-ok" : "bg-surface-3 text-muted")}>
                          {change.text}
                        </span>
                      )}
                    </div>
                    <p className="num mt-0.5 text-[15px] tabular-nums text-fg">{setsOr(g.sets, timed)}</p>
                    {last && (
                      <p className="mt-0.5 text-xs text-dim">
                        Última vez, {formatDateShort(last.date)}: {setsOr(last.sets, timed)}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </CardBody>
      </Card>

      <div className="mt-5 flex flex-wrap gap-2">
        <LinkButton href="/hoje">Voltar para Hoje</LinkButton>
        <LinkButton href="/treino/historico" variant="secondary">
          Ver histórico
        </LinkButton>
        <ShareButton text={shareText} />
        <SheetButton title="Corrigir a duração" label="Corrigir duração" variant="ghost" size="sm" description="Se o treino ficou aberto mais tempo do que você treinou, informe a duração real (sem pausas).">
          <ActionForm action={correctSessionDuration} className="space-y-4">
            <input type="hidden" name="sessionId" value={session.id} />
            <Field label="Duração (minutos)" htmlFor="summary-minutes">
              <Input id="summary-minutes" name="minutes" type="number" inputMode="numeric" min={1} max={MAX_SESSION_SEC / 60} required defaultValue={String(minutes)} />
            </Field>
            <SubmitButton size="lg" className="w-full">
              Salvar duração
            </SubmitButton>
          </ActionForm>
        </SheetButton>
      </div>
      <p className="mt-6 text-center text-xs text-dim">
        Descanse bem: <Link href="/recuperacao" className="text-go underline decoration-leaf/50 underline-offset-2 hover:decoration-leaf">registre o sono e a recuperação</Link> para o app ajustar o próximo treino.
      </p>
    </div>
  );
}

function Stat({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-line bg-surface px-4 py-3">
      <p className="flex items-center gap-1.5 text-xs font-semibold text-dim">
        <span className="text-accent-bright">{icon}</span>
        {label}
      </p>
      <p className="num mt-1 text-2xl font-bold tabular-nums text-fg">{value}</p>
    </div>
  );
}
