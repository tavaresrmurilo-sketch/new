import { CalendarDays, Clock3, Dumbbell, Flame, Layers3, Trophy } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ShareButton } from "@/components/gamification/share-button";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { LinkButton } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/field";
import { SheetButton } from "@/components/ui/sheet";
import { getContext } from "@/lib/context";
import { getPreviousPlanSession, getSessionDetail } from "@/lib/data/training";
import { formatDateLong, formatDuration } from "@/lib/dates";
import { formatSeconds, isTimedSet } from "@/lib/training/completion";
import { formatKg } from "@/lib/training/progress";
import { formatRecord, parseStoredRecords } from "@/lib/training/records";
import { MAX_SESSION_SEC } from "@/lib/training/session-clock";
import { isUuid } from "@/lib/validation";
import { correctSessionDuration } from "../../actions";
import { SummaryHero } from "./summary-hero";

export const metadata: Metadata = { title: "Resumo do treino" };

const RECORD_LABEL: Record<string, string> = { carga: "Maior carga", repeticoes: "Mais repetições", tempo: "Maior tempo" };

function delta(current: number, previous: number): string | null {
  if (previous <= 0) return null;
  const pct = Math.round(((current - previous) / previous) * 100);
  if (pct === 0) return "igual à última vez";
  return `${pct > 0 ? "+" : ""}${pct}% em relação à última vez`;
}

export default async function SessionSummaryPage({ params }: PageProps<"/treino/resumo/[id]">) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const { user } = await getContext();
  const session = await getSessionDetail(user.id, id);
  if (!session) notFound();
  if (session.status === "em_andamento") redirect(`/treino/sessao/${session.id}`);

  const previous = session.planId ? await getPreviousPlanSession(user.id, session.planId, session.startedAt) : null;
  const records = parseStoredRecords(session.records);
  const minutes = Math.max(1, Math.round((session.durationSec ?? 0) / 60));
  const done = session.sets.filter((s) => s.completed);
  const groups: Array<{ key: string; name: string; measure: string; sets: typeof done }> = [];
  for (const s of done) {
    const key = `${s.position}:${s.exerciseId}`;
    let group = groups.find((g) => g.key === key);
    if (!group) {
      group = { key, name: s.exercise.name, measure: s.exercise.measure, sets: [] };
      groups.push(group);
    }
    group.sets.push(s);
  }
  const { summary } = session;
  const shareText = [
    `Treino concluído no PROJECT 2027: ${session.planName}`,
    `${formatDuration(minutes)} · ${summary.completedSets} séries · ${summary.exercises} exercícios${summary.volumeKg > 0 ? ` · ${summary.volumeKg.toLocaleString("pt-BR")} kg de volume` : ""}`,
    records.length > 0 ? `${records.length} ${records.length === 1 ? "recorde pessoal" : "recordes pessoais"}!` : "",
  ]
    .filter(Boolean)
    .join("\n");

  return (
    <div className="mx-auto max-w-3xl">
      <SummaryHero planName={session.planName} records={records.length} />

      <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat icon={<Clock3 className="size-4" />} label="Duração" value={formatDuration(minutes)} />
        <Stat icon={<Layers3 className="size-4" />} label="Séries" value={String(summary.completedSets)} />
        <Stat icon={<Dumbbell className="size-4" />} label="Exercícios" value={String(summary.exercises)} />
        <Stat icon={<Flame className="size-4" />} label="Volume" value={summary.volumeKg > 0 ? `${summary.volumeKg.toLocaleString("pt-BR")} kg` : "—"} />
      </div>

      <p className="mt-3 flex items-center gap-2 text-sm text-muted">
        <CalendarDays className="size-4 text-dim" aria-hidden />
        {formatDateLong(session.date)}
        {session.perceivedEffort ? ` · esforço ${session.perceivedEffort}/10` : ""}
      </p>

      {previous && (
        <p className="mt-2 text-sm text-muted">
          Comparado ao treino desta ficha em {formatDateLong(previous.date).toLowerCase()}:{" "}
          <span className="font-medium text-fg">{delta(summary.volumeKg, previous.summary.volumeKg) ?? `${previous.summary.completedSets} séries na última vez`}</span>
        </p>
      )}

      {records.length > 0 && (
        <Card className="mt-5">
          <CardHeader label="Recordes pessoais" icon={<Trophy className="size-3.5" />} title={records.length === 1 ? "1 recorde neste treino" : `${records.length} recordes neste treino`} />
          <CardBody className="pt-3">
            <ul className="space-y-2">
              {records.map((r, i) => (
                <li key={`${r.exerciseId}-${r.kind}-${i}`} className="flex items-start gap-3 rounded-2xl bg-warn/10 px-3 py-2.5">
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
        <CardHeader label="Exercícios" icon={<Dumbbell className="size-3.5" />} title="O que você fez" />
        <CardBody className="pt-3">
          {groups.length === 0 ? (
            <p className="text-sm text-muted">Nenhuma série registrada.</p>
          ) : (
            <ul className="divide-y divide-line">
              {groups.map((g) => (
                <li key={g.key} className="py-3">
                  <p className="text-[15px] font-semibold text-fg">{g.name}</p>
                  <p className="mt-1 flex flex-wrap gap-1.5">
                    {g.sets.map((s) => (
                      <span key={s.id} className="num rounded-full border border-line bg-surface-2 px-2.5 py-0.5 text-xs text-muted">
                        {isTimedSet(g.measure, s) ? formatSeconds(s.durationSec) : `${s.reps ?? "—"} × ${s.loadKg ? formatKg(s.loadKg) : "peso do corpo"}`}
                      </span>
                    ))}
                  </p>
                </li>
              ))}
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
        Descanse bem: <Link href="/recuperacao" className="text-accent-bright underline decoration-accent-bright/40 underline-offset-2">registre o sono e a recuperação</Link> para o app ajustar o próximo treino.
      </p>
    </div>
  );
}

function Stat({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-line bg-surface px-4 py-3">
      <p className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-dim">
        <span className="text-accent-bright">{icon}</span>
        {label}
      </p>
      <p className="num mt-1 text-2xl font-bold tabular-nums text-fg">{value}</p>
    </div>
  );
}
