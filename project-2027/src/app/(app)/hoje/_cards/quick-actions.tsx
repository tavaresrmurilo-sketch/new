import { CalendarPlus, Dumbbell, HeartPulse, ListPlus, Moon, Play } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { CheckinForm } from "@/components/features/checkin-form";
import { SleepForm } from "@/components/features/sleep-form";
import { StartWorkoutButton } from "@/components/features/start-workout";
import { SheetButton } from "@/components/ui/sheet";
import { EventForm } from "../../agenda/_components/event-form";
import { TaskForm } from "../../agenda/_components/task-form";

const tile =
  "flex h-[76px] w-full flex-col items-center justify-center gap-1 rounded-2xl border border-line bg-surface px-1 text-center text-[13px] font-semibold leading-tight text-fg transition-[transform,border-color,background-color] duration-150 hover:border-accent-line hover:bg-accent-soft hover:text-fg active:scale-[0.97] motion-reduce:active:scale-100 whitespace-normal";
const Icon = ({ children }: { children: ReactNode }) => (
  <span className="flex size-8 items-center justify-center rounded-full bg-accent-soft text-accent-bright [&>svg]:size-[17px]" aria-hidden>
    {children}
  </span>
);

/** O que se faz em um toque: treinar, dizer como está (ou como dormiu, de manhã), anotar uma tarefa e agendar um compromisso. */
export function QuickActionsCard({
  today,
  activeSessionId,
  todayPlanId,
  sleepMissing,
  defaults,
  googleConnected,
}: {
  today: string;
  activeSessionId: string | null;
  todayPlanId: string | null;
  sleepMissing: boolean;
  defaults: { bedtime: string; wakeTime: string };
  /** Com a Google Agenda ligada, o compromisso pode ir para lá também. */
  googleConnected: boolean;
}) {
  return (
    <section aria-label="Ações rápidas">
      <ul className="grid grid-cols-4 gap-2">
        <li>
          {activeSessionId ? (
            <Link href={`/treino/sessao/${activeSessionId}`} className={tile}>
              <Icon>
                <Play />
              </Icon>
              Continuar treino
            </Link>
          ) : (
            <StartWorkoutButton
              planId={todayPlanId}
              variant="ghost"
              className={tile}
              label="Treinar"
              icon={
                <Icon>
                  <Dumbbell />
                </Icon>
              }
            />
          )}
        </li>
        <li>
          {sleepMissing ? (
            <SheetButton
              title="Como foi sua noite?"
              variant="ghost"
              className={tile}
              label="Sono"
              icon={
                <Icon>
                  <Moon />
                </Icon>
              }
            >
              <SleepForm date={today} maxDate={today} defaults={defaults} />
            </SheetButton>
          ) : (
            <SheetButton
              title="Check-in de hoje"
              variant="ghost"
              className={tile}
              label="Check-in"
              icon={
                <Icon>
                  <HeartPulse />
                </Icon>
              }
            >
              <CheckinForm />
            </SheetButton>
          )}
        </li>
        <li>
          <SheetButton
            title="Nova tarefa"
            variant="ghost"
            className={tile}
            label="Tarefa"
            icon={
              <Icon>
                <ListPlus />
              </Icon>
            }
          >
            <TaskForm defaults={{ dueDate: today }} />
          </SheetButton>
        </li>
        <li>
          <SheetButton
            title="Novo compromisso"
            variant="ghost"
            className={tile}
            label="Agendar"
            icon={
              <Icon>
                <CalendarPlus />
              </Icon>
            }
          >
            <EventForm defaults={{ date: today, category: "pessoal" }} googleConnected={googleConnected} />
          </SheetButton>
        </li>
      </ul>
    </section>
  );
}
