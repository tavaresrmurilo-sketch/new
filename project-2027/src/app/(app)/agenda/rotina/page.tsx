import { Plus } from "lucide-react";
import type { Metadata } from "next";
import { HabitTracker } from "@/components/features/habit-tracker";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { SheetButton } from "@/components/ui/sheet";
import { getContext } from "@/lib/context";
import { getHabitsWithLogs } from "@/lib/data/habits";
import { addDays, eachDay, startOfWeek } from "@/lib/dates";
import { LegacyReview } from "@/app/(app)/_legacy/legacy-review";
import { getLegacyItems } from "@/lib/data/legacy";
import { AgendaNav } from "../_components/agenda-nav";
import { HabitForm } from "../_components/habit-form";
import { HabitManager } from "../_components/habit-manager";
import { RoutineForm } from "../_components/routine-form";

export const metadata: Metadata = { title: "Rotina e hábitos" };

export default async function RoutinePage() {
  const { user, profile, today } = await getContext();
  const weekStart = startOfWeek(today);
  const [habits, legacy] = await Promise.all([getHabitsWithLogs(user.id, addDays(today, -29), addDays(weekStart, 6)), getLegacyItems(user.id, profile)]);
  const weekDays = eachDay(weekStart, addDays(weekStart, 6));
  return (
    <div>
      <PageHeader eyebrow="Organização" title="Rotina e hábitos" subtitle="Horários que organizam o seu dia e os hábitos que sustentam a sua saúde." />
      <AgendaNav />
      <LegacyReview items={legacy} />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader
            label="Hábitos"
            title="Esta semana"
            action={
              <SheetButton title="Novo hábito" label="Novo" icon={<Plus className="size-4" />} variant="secondary" size="sm">
                <HabitForm />
              </SheetButton>
            }
          />
          <CardBody className="pt-1">
            {habits.length === 0 ? (
              <EmptyState compact title="Nenhum hábito" description="Crie hábitos que você quer manter no dia a dia — beber água, alongar, dormir no horário." />
            ) : (
              <>
                <HabitTracker habits={habits.map((h) => ({ id: h.id, name: h.name, targetDays: h.targetDays, doneDates: h.doneDates }))} days={weekDays} today={today} />
                <div className="mt-6 border-t border-line pt-4">
                  <p className="group-title mb-1">Gerenciar</p>
                  <HabitManager
                    habits={habits.map((h) => ({ id: h.id, name: h.name, targetDays: h.targetDays, doneLast30: h.doneDates.filter((d) => d >= addDays(today, -29) && d <= today).length }))}
                  />
                </div>
              </>
            )}
          </CardBody>
        </Card>
        <Card>
          <CardHeader label="Horários base" title="Rotina diária" />
          <CardBody>
            <RoutineForm
              defaults={{
                wakeTime: profile.wakeTime,
                sleepTime: profile.sleepTime,
                gymTime: profile.gymTime,
                gymDurationMin: profile.gymDurationMin,
                gymDays: profile.gymDays,
                mealTimes: profile.mealTimes,
              }}
            />
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
