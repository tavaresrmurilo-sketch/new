import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getContext } from "@/lib/context";
import { getExerciseOptions, getExercisesByIds, getLastPerformance, getPlan, getSessionDetail } from "@/lib/data/training";
import { MUSCLE_GROUP_LABEL } from "@/lib/training/exercise-library";
import { isUuid } from "@/lib/validation";
import { SessionLogger, type LoggerExercise } from "./session-logger";

export const metadata: Metadata = { title: "Treino em andamento" };

export default async function SessionPage({ params }: PageProps<"/treino/sessao/[id]">) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const { user } = await getContext();
  const session = await getSessionDetail(user.id, id);
  if (!session) notFound();
  if (session.status !== "em_andamento") redirect("/treino/historico");

  const exerciseIds = [...new Set(session.sets.map((s) => s.exerciseId))];
  const [details, last, plan, options] = await Promise.all([
    getExercisesByIds(user.id, exerciseIds),
    getLastPerformance(user.id, exerciseIds),
    session.planId ? getPlan(user.id, session.planId) : Promise.resolve(null),
    getExerciseOptions(user.id),
  ]);
  const detailMap = new Map(details.map((d) => [d.id, d]));
  const planNotes = new Map((plan?.items ?? []).map((i) => [i.exerciseId, i.notes]));

  const groups: LoggerExercise[] = [];
  const byKey = new Map<string, LoggerExercise>();
  for (const s of session.sets) {
    const key = `${s.position}:${s.exerciseId}`;
    let group = byKey.get(key);
    if (!group) {
      const d = detailMap.get(s.exerciseId);
      const lastPerf = last.get(s.exerciseId);
      group = {
        key,
        exerciseId: s.exerciseId,
        name: s.exercise.name,
        muscleGroup: MUSCLE_GROUP_LABEL[s.exercise.muscleGroup as keyof typeof MUSCLE_GROUP_LABEL] ?? s.exercise.muscleGroup,
        equipment: s.exercise.equipment,
        measure: s.exercise.measure,
        instructions: d?.instructions ?? "",
        safetyTips: d?.safetyTips ?? "",
        divingBenefit: d?.divingBenefit ?? "",
        notes: planNotes.get(s.exerciseId) ?? "",
        last: lastPerf ? { loadKg: lastPerf.loadKg, reps: lastPerf.reps, date: lastPerf.date } : null,
        sets: [],
      };
      byKey.set(key, group);
      groups.push(group);
    }
    group.sets.push({
      id: s.id,
      setNumber: s.setNumber,
      targetReps: s.targetReps,
      reps: s.reps,
      loadKg: s.loadKg,
      durationSec: s.durationSec,
      restSeconds: s.restSeconds,
      completed: s.completed,
    });
  }

  return (
    <SessionLogger
      sessionId={session.id}
      planName={session.planName}
      startedAtIso={session.startedAt.toISOString()}
      nowIso={new Date().toISOString()}
      exercises={groups}
      options={options.map((e) => ({ id: e.id, name: e.name, muscleGroup: e.muscleGroup, equipment: e.equipment, measure: e.measure, custom: Boolean(e.userId) }))}
    />
  );
}
