import { ChefHat, Dumbbell, HeartPulse, Moon, Play } from "lucide-react";
import Link from "next/link";
import { CheckinForm } from "@/components/features/checkin-form";
import { SleepForm } from "@/components/features/sleep-form";
import { StartWorkoutButton } from "@/components/features/start-workout";
import { SheetButton } from "@/components/ui/sheet";
import { addDays } from "@/lib/dates";
import type { MealSlot } from "@/lib/db/schema";
import type { WaterContainer } from "@/lib/hydration";
import { MEAL_SLOTS } from "@/lib/nutrition/slots";
import { PlanMealForm } from "../../nutricao/_components/plan-meal-form";
import { QuickWaterButton } from "./quick-water";

const tile =
  "flex h-[84px] w-full flex-col items-center justify-center gap-1.5 rounded-2xl border border-line bg-surface-2/70 px-2 text-center text-[13px] font-semibold leading-tight text-fg transition-[transform,border-color,background-color] duration-150 hover:border-accent-line hover:bg-accent-soft active:scale-[0.97] motion-reduce:active:scale-100";
const icon = "flex size-8 items-center justify-center rounded-xl bg-accent-soft text-accent-bright";

/** Ações mais usadas do dia, a um toque: água, treino, refeição e check-in (ou sono, de manhã). */
export function QuickActionsCard({
  today,
  container,
  activeSessionId,
  todayPlanId,
  mealSlot,
  sleepMissing,
  defaults,
}: {
  today: string;
  container: WaterContainer;
  activeSessionId: string | null;
  todayPlanId: string | null;
  mealSlot: MealSlot;
  sleepMissing: boolean;
  defaults: { bedtime: string; wakeTime: string };
}) {
  return (
    <section aria-label="Ações rápidas" className="lg:col-span-2">
      <ul className="grid grid-cols-4 gap-2">
        <li>
          <QuickWaterButton container={container} className={tile} iconClassName={icon} />
        </li>
        <li>
          {activeSessionId ? (
            <Link href={`/treino/sessao/${activeSessionId}`} className={tile}>
              <span className={icon}>
                <Play className="size-4" aria-hidden />
              </span>
              Continuar treino
            </Link>
          ) : (
            <StartWorkoutButton planId={todayPlanId} variant="ghost" className={tile} label="Treinar" icon={<span className={icon}><Dumbbell className="size-4" aria-hidden /></span>} />
          )}
        </li>
        <li>
          <SheetButton title="Registrar refeição" variant="ghost" className={tile} label="Refeição" icon={<span className={icon}><ChefHat className="size-4" aria-hidden /></span>}>
            <PlanMealForm date={today} slot={mealSlot} slots={MEAL_SLOTS} minDate={addDays(today, -30)} maxDate={today} mode="feita" />
          </SheetButton>
        </li>
        <li>
          {sleepMissing ? (
            <SheetButton title="Como foi sua noite?" variant="ghost" className={tile} label="Sono" icon={<span className={icon}><Moon className="size-4" aria-hidden /></span>}>
              <SleepForm date={today} maxDate={today} defaults={defaults} />
            </SheetButton>
          ) : (
            <SheetButton title="Check-in de hoje" variant="ghost" className={tile} label="Check-in" icon={<span className={icon}><HeartPulse className="size-4" aria-hidden /></span>}>
              <CheckinForm />
            </SheetButton>
          )}
        </li>
      </ul>
    </section>
  );
}
