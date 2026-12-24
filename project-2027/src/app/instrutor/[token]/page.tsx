import { Dumbbell, Link2Off, Pencil, Plus, ShieldCheck, Trophy } from "lucide-react";
import type { Metadata } from "next";
import { LogoMark, Wordmark } from "@/components/shell/logo";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { SectionTitle } from "@/components/ui/page-header";
import { SheetButton } from "@/components/ui/sheet";
import { getExerciseOptions, getHistory, getPlansWithItems, getStrengthBests } from "@/lib/data/training";
import { addDays, formatDateBr, formatDateShort, weekdayLong, zonedNow } from "@/lib/dates";
import { isEnabled } from "@/lib/flags";
import { plural } from "@/lib/plural";
import { resolveShareLink } from "@/lib/share-links";
import { LEVEL_LABEL, placePhrase } from "@/lib/profile-options";
import { availableEquipment } from "@/lib/training/equipment";
import { MUSCLE_GROUP_LABEL } from "@/lib/training/exercise-library";
import { detailsFrom, toExerciseOption } from "@/lib/training/options";
import { schemeOf } from "@/lib/training/set-scheme";
import { AddPlanItemForm, PlanItemRow, type PlanItemActions } from "@/app/(app)/treino/_components/plan-item-forms";
import { PlanForm } from "@/app/(app)/treino/_components/plan-form";
import { planColor } from "@/app/(app)/treino/_components/plan-color";
import { instructorAddItem, instructorCreatePlan, instructorDuplicateItem, instructorMoveItem, instructorRemoveItem, instructorReplaceItem, instructorUpdateItem, instructorUpdatePlan } from "./actions";

export const metadata: Metadata = {
  title: "Fichas de treino · acesso do profissional",
  referrer: "no-referrer",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";

const HISTORY_DAYS = 42;

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="app-backdrop min-h-dvh">
      <header className="safe-top border-b border-line">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-4 sm:px-6">
          <LogoMark className="size-8" />
          <Wordmark className="text-[18px]" />
          <Badge tone="accent" className="ml-auto">
            Acesso do profissional
          </Badge>
        </div>
      </header>
      <main className="mx-auto w-full max-w-3xl px-4 pb-[calc(48px+env(safe-area-inset-bottom))] pt-6 sm:px-6">{children}</main>
    </div>
  );
}

function minutesBetween(start: Date, end: Date | null): number | null {
  if (!end) return null;
  const m = Math.round((end.getTime() - start.getTime()) / 60_000);
  return m > 0 && m < 600 ? m : null;
}

function formatSet(s: { reps: number | null; loadKg: number | null; durationSec: number | null }, measure: string): string {
  if (measure === "tempo" || (s.durationSec && !s.reps)) return `${s.durationSec ?? 0}s`;
  const reps = s.reps ?? 0;
  return s.loadKg ? `${reps}×${s.loadKg.toLocaleString("pt-BR")} kg` : `${reps}`;
}

export default async function InstructorPage({ params }: PageProps<"/instrutor/[token]">) {
  const { token } = await params;
  const link = (await isEnabled("link_profissional")) ? await resolveShareLink(token) : null;

  if (!link) {
    return (
      <Shell>
        <Card className="mt-10">
          <EmptyState
            icon={<Link2Off />}
            title="Link inválido ou expirado"
            description="Este acesso não está mais disponível. Peça um novo link a quem compartilhou (é gerado em Ajustes › Acesso do profissional)."
          />
        </Card>
      </Shell>
    );
  }

  const today = zonedNow(link.timezone).date;
  const [plans, exercises, history, bests] = await Promise.all([
    getPlansWithItems(link.userId),
    getExerciseOptions(link.userId),
    getHistory(link.userId, addDays(today, -HISTORY_DAYS), today),
    getStrengthBests(link.userId),
  ]);
  const active = plans.filter((p) => p.isActive);
  const archivedCount = plans.length - active.length;
  const options = exercises.map(toExerciseOption);
  const byId = new Map(exercises.map((e) => [e.id, e]));
  const equipment = availableEquipment(link.equipment, link.trainingPlace);
  const swap = { options, equipment: [...equipment.tags], equipmentInformed: equipment.informed };
  const actions: PlanItemActions = {
    add: instructorAddItem.bind(null, token),
    update: instructorUpdateItem.bind(null, token),
    remove: instructorRemoveItem.bind(null, token),
    move: instructorMoveItem.bind(null, token),
    replace: instructorReplaceItem.bind(null, token),
    duplicate: instructorDuplicateItem.bind(null, token),
  };
  const firstName = link.athleteName.split(" ")[0];
  const fmt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: link.timezone });
  const sessions = [...history].reverse();

  return (
    <Shell>
      <p className="label-caps text-accent-bright">Fichas de treino</p>
      <h1 className="num mt-2 text-[40px] font-bold uppercase leading-none tracking-tight text-fg">{link.athleteName}</h1>
      <p className="mt-3 text-sm text-muted">
        Nível {(LEVEL_LABEL[link.experienceLevel] ?? "iniciante").toLowerCase()} · treina {placePhrase(link.trainingPlace)}
      </p>
      <p className="mt-1 text-xs text-dim">
        Link “{link.label}” · válido até {formatDateBr(zonedNow(link.timezone, link.expiresAt).date)}
      </p>

      <div className="mt-5 flex items-start gap-3 rounded-2xl border border-line bg-surface px-4 py-3 text-xs leading-relaxed text-muted">
        <ShieldCheck className="mt-0.5 size-4 shrink-0 text-accent-bright" />
        <span>
          Priorize técnica correta, progressão gradual de carga, aquecimento e dias de descanso. As alterações aparecem para {firstName} como feitas por “{link.label}”.
        </span>
      </div>

      <SectionTitle
        className="mt-8"
        action={
          <SheetButton title="Nova ficha" label="Nova ficha" icon={<Plus className="size-4" />} variant="soft" size="sm">
            <PlanForm action={instructorCreatePlan.bind(null, token)} />
          </SheetButton>
        }
      >
        Fichas ativas
      </SectionTitle>

      {active.length === 0 ? (
        <Card>
          <EmptyState icon={<Dumbbell />} title="Nenhuma ficha ativa" description="Crie a primeira ficha com os exercícios, séries, repetições e descanso." />
        </Card>
      ) : (
        <div className="space-y-6">
          {active.map((plan) => {
            const days = [...plan.weekdays].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
            return (
              <section key={plan.id} aria-labelledby={`plan-${plan.id}`}>
                <Card>
                  <CardBody className="pt-5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h2 id={`plan-${plan.id}`} className="flex items-center gap-2 text-lg font-semibold text-fg">
                          <span className="size-2.5 shrink-0 rounded-full" style={{ background: planColor(plan.color) }} />
                          {plan.name}
                        </h2>
                        {plan.focus && <p className="mt-0.5 text-sm text-muted">{plan.focus}</p>}
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {days.length === 0 ? <Badge>Sem dia fixo</Badge> : days.map((d) => <Badge key={d} tone="accent">{weekdayLong(d)}</Badge>)}
                        </div>
                      </div>
                      <SheetButton title="Editar ficha" ariaLabel={`Editar ${plan.name}`} icon={<Pencil className="size-4" />} variant="secondary" size="icon-sm">
                        <PlanForm
                          action={instructorUpdatePlan.bind(null, token)}
                          defaults={{ id: plan.id, name: plan.name, focus: plan.focus, notes: plan.notes, weekdays: plan.weekdays, color: plan.color, reminderTime: plan.reminderTime }}
                        />
                      </SheetButton>
                    </div>
                    {plan.notes && <p className="mt-3 whitespace-pre-line rounded-2xl bg-surface-2 px-4 py-3 text-sm leading-relaxed text-muted">{plan.notes}</p>}
                    <p className="mt-3 text-[11px] text-dim">
                      Atualizada em {fmt.format(plan.updatedAt)}
                      {plan.updatedBy === "instrutor" ? ` por ${plan.updatedByName ?? "profissional"}` : ` por ${firstName}`}
                    </p>
                  </CardBody>
                </Card>
                {plan.items.length > 0 && (
                  <ol className="mt-2.5 space-y-2.5">
                    {plan.items.map((item, i) => (
                      <li key={item.id}>
                        <PlanItemRow
                          item={{ id: item.id, sets: item.sets, reps: item.reps, targetLoadKg: item.targetLoadKg, restSeconds: item.restSeconds, notes: item.notes, exerciseName: item.exercise.name, measure: item.exercise.measure, scheme: schemeOf(item) }}
                          index={i}
                          isFirst={i === 0}
                          isLast={i === plan.items.length - 1}
                          muscleLabel={MUSCLE_GROUP_LABEL[item.exercise.muscleGroup as keyof typeof MUSCLE_GROUP_LABEL] ?? item.exercise.muscleGroup}
                          equipment={item.exercise.equipment}
                          actions={actions}
                          info={byId.has(item.exerciseId) ? detailsFrom(byId.get(item.exerciseId)!, byId) : undefined}
                          target={{ id: item.exerciseId, name: item.exercise.name, muscleGroup: item.exercise.muscleGroup, category: byId.get(item.exerciseId)?.category ?? "forca", equipment: item.exercise.equipment, measure: item.exercise.measure }}
                          swap={swap}
                        />
                      </li>
                    ))}
                  </ol>
                )}
                <div className="mt-2.5">
                  <SheetButton title={`Adicionar a ${plan.name}`} label="Adicionar exercício" icon={<Plus className="size-4" />} variant="ghost" size="sm" className="w-full border border-dashed border-line">
                    <AddPlanItemForm planId={plan.id} options={options} actions={actions} />
                  </SheetButton>
                </div>
              </section>
            );
          })}
        </div>
      )}
      {archivedCount > 0 && (
        <p className="mt-3 text-xs text-dim">
          {archivedCount} {archivedCount === 1 ? "ficha arquivada não aparece" : "fichas arquivadas não aparecem"} aqui.
        </p>
      )}

      <SectionTitle className="mt-10">Treinos das últimas 6 semanas</SectionTitle>
      {sessions.length === 0 ? (
        <Card>
          <EmptyState compact title="Nenhum treino registrado no período" description="Os treinos concluídos no app aparecem aqui com séries, repetições e cargas." />
        </Card>
      ) : (
        <ul className="space-y-2">
          {sessions.map((s) => {
            const minutes = minutesBetween(s.startedAt, s.finishedAt);
            return (
              <li key={s.id}>
                <details className="group rounded-card border border-line bg-surface">
                  <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 marker:content-none">
                    <div className="min-w-0 flex-1">
                      <p className="text-[15px] font-semibold text-fg">{s.planName}</p>
                      <p className="text-xs text-muted">
                        {formatDateShort(s.date)}
                        {minutes ? ` · ${minutes} min` : ""} · {plural(s.summary.completedSets, "série", "séries")}
                        {s.summary.volumeKg > 0 ? ` · ${s.summary.volumeKg.toLocaleString("pt-BR")} kg de volume` : ""}
                        {s.perceivedEffort ? ` · esforço ${s.perceivedEffort}/10` : ""}
                      </p>
                    </div>
                    <span className="text-xs font-semibold text-accent-bright group-open:hidden">Ver</span>
                  </summary>
                  <div className="border-t border-line px-4 pb-4 pt-3">
                    <ul className="space-y-1.5 text-sm">
                      {s.exercises.map((e) => (
                        <li key={`${s.id}-${e.exerciseId}-${e.sets[0]?.setNumber ?? 0}`} className="flex flex-wrap justify-between gap-x-3">
                          <span className="text-fg">{e.name}</span>
                          <span className="num text-muted">{e.sets.map((set) => formatSet(set, e.measure)).join(" · ")}</span>
                        </li>
                      ))}
                    </ul>
                    {link.showNotes && s.notes && <p className="mt-3 whitespace-pre-line rounded-xl bg-surface-2 px-3 py-2 text-xs leading-relaxed text-muted">Observação de {firstName}: {s.notes}</p>}
                  </div>
                </details>
              </li>
            );
          })}
        </ul>
      )}

      {bests.length > 0 && (
        <>
          <SectionTitle className="mt-10">Melhores marcas</SectionTitle>
          <Card>
            <CardBody className="py-1">
              <ul className="divide-y divide-line">
                {bests.map((b) => (
                  <li key={b.exerciseId} className="flex items-center gap-3 py-3">
                    <Trophy className="size-4 shrink-0 text-accent" />
                    <span className="min-w-0 flex-1 truncate text-sm text-fg">{b.name}</span>
                    <span className="num text-sm text-muted">
                      {b.reps}×{b.bestLoad.toLocaleString("pt-BR")} kg · {formatDateShort(b.date)}
                    </span>
                  </li>
                ))}
              </ul>
            </CardBody>
          </Card>
        </>
      )}

      <p className="mt-10 text-center text-[11px] leading-relaxed text-dim">
        Acesso restrito às fichas e ao histórico de treinos. {firstName} pode revogar este link a qualquer momento.
      </p>
    </Shell>
  );
}
