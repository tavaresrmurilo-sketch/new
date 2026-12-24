import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getContext } from "@/lib/context";
import { getExerciseOptions, getExercisesByIds, getPlan, getPreviousBests, getRecentExerciseSessions, getSessionDetail } from "@/lib/data/training";
import { availableEquipment } from "@/lib/training/equipment";
import { MUSCLE_GROUP_LABEL } from "@/lib/training/exercise-library";
import { detailsFrom, toExerciseOption } from "@/lib/training/options";
import { forgottenReason, startedLabel, suggestedDurationSec } from "@/lib/training/session-clock";
import { isUuid } from "@/lib/validation";
import { SessionLogger } from "./session-logger";
import type { LoggerExercise } from "./set-values";

export const metadata: Metadata = { title: "Treino em andamento" };

export default async function SessionPage({ params, searchParams }: PageProps<"/treino/sessao/[id]">) {
  const { id } = await params;
  const openFinish = (await searchParams).concluir === "1";
  if (!isUuid(id)) notFound();
  const { user, profile, ageGroup, today, nowMs: now } = await getContext();
  const session = await getSessionDetail(user.id, id);
  if (!session) notFound();
  if (session.status !== "em_andamento") redirect(`/treino/resumo/${session.id}`);
  const clock = { startedAt: session.startedAt, pausedAt: session.pausedAt, pausedSec: session.pausedSec, lastActivityAt: session.lastActivityAt };
  const reason = forgottenReason(clock, now, session.date, today);

  const exerciseIds = [...new Set(session.sets.map((s) => s.exerciseId))];
  const minor = ageGroup === "adolescente";
  const [details, recent, bests, plan, options] = await Promise.all([
    getExercisesByIds(user.id, exerciseIds),
    getRecentExerciseSessions(user.id, exerciseIds, 3),
    // Aviso de recorde durante o treino só para adultos: um menor não é incentivado a buscar carga.
    minor ? null : getPreviousBests(user.id, exerciseIds, session.id),
    session.planId ? getPlan(user.id, session.planId) : Promise.resolve(null),
    getExerciseOptions(user.id),
  ]);
  // Exercícios com o nome da ficha ligados à biblioteca: a demonstração vem do exercício-base.
  const baseIds = [...new Set(details.map((d) => d.basedOnId).filter((id): id is string => Boolean(id) && !exerciseIds.includes(id as string)))];
  const bases = baseIds.length > 0 ? await getExercisesByIds(user.id, baseIds) : [];
  const detailMap = new Map([...details, ...bases].map((d) => [d.id, d]));
  const planNotes = new Map((plan?.items ?? []).map((i) => [i.exerciseId, i.notes]));
  const equipment = availableEquipment(profile.equipment, profile.trainingPlace);

  const groups: LoggerExercise[] = [];
  const byKey = new Map<string, LoggerExercise>();
  for (const s of session.sets) {
    const key = `${s.position}:${s.exerciseId}`;
    let group = byKey.get(key);
    if (!group) {
      const d = detailMap.get(s.exerciseId);
      group = {
        key,
        exerciseId: s.exerciseId,
        position: s.position,
        name: s.exercise.name,
        muscleGroupKey: s.exercise.muscleGroup,
        muscleGroup: MUSCLE_GROUP_LABEL[s.exercise.muscleGroup as keyof typeof MUSCLE_GROUP_LABEL] ?? s.exercise.muscleGroup,
        category: d?.category ?? "forca",
        equipment: s.exercise.equipment,
        measure: s.exercise.measure,
        details: d
          ? detailsFrom(d, detailMap)
          : { name: s.exercise.name, muscleGroup: s.exercise.muscleGroup, category: "forca", equipment: s.exercise.equipment, measure: s.exercise.measure, instructions: "", safetyTips: "", benefit: "", demo: null },
        notes: planNotes.get(s.exerciseId) ?? "",
        recent: recent.get(s.exerciseId) ?? [],
        best: bests?.get(s.exerciseId) ?? null,
        sets: [],
      };
      byKey.set(key, group);
      groups.push(group);
    }
    group.sets.push({
      id: s.id,
      setNumber: s.setNumber,
      targetReps: s.targetReps,
      targetLoadKg: s.targetLoadKg,
      reps: s.reps,
      loadKg: s.loadKg,
      durationSec: s.durationSec,
      restSeconds: s.restSeconds,
      completed: s.completed,
    });
  }

  // Continua de onde parou: o exercício da última série marcada.
  const latest = session.sets.reduce<(typeof session.sets)[number] | null>((a, b) => (b.completed && b.completedAt && (!a?.completedAt || b.completedAt > a.completedAt) ? b : a), null);

  return (
    <SessionLogger
      sessionId={session.id}
      planName={session.planName}
      startedAtIso={session.startedAt.toISOString()}
      pausedAtIso={session.pausedAt?.toISOString() ?? null}
      pausedSec={session.pausedSec}
      startedLabel={startedLabel(session.startedAt, today, profile.timezone)}
      forgotten={reason ? { reason, suggestedMin: Math.round(suggestedDurationSec(clock) / 60) } : null}
      nowIso={new Date(now).toISOString()}
      exercises={groups}
      lastExerciseKey={latest ? `${latest.position}:${latest.exerciseId}` : null}
      options={options.map(toExerciseOption)}
      equipment={[...equipment.tags]}
      equipmentInformed={equipment.informed}
      minor={minor}
      hasPlan={Boolean(session.planId)}
      openFinish={openFinish}
    />
  );
}
