import { CalendarPlus, HeartPulse, ListPlus, MessageCircle, Moon } from "lucide-react";
import type { ReactNode } from "react";
import { CheckinForm } from "@/components/features/checkin-form";
import { SleepForm } from "@/components/features/sleep-form";
import { StartWorkoutButton } from "@/components/features/start-workout";
import Link from "@/components/ui/link";
import { SheetButton } from "@/components/ui/sheet";
import { AppleIcon, DumbbellIcon } from "@/components/ui/symbols";
import type { MealSlot } from "@/lib/db/schema";
import { EventForm } from "../../agenda/_components/event-form";
import { TaskForm } from "../../agenda/_components/task-form";
import { HomeTitle } from "../_components/home-title";
import { RegisterMeal } from "./meals";

const tile =
  "u-rounded-20 flex h-full min-h-[84px] w-full flex-col items-center justify-center gap-1.5 whitespace-normal border border-line bg-surface px-1 py-2.5 text-center text-base font-bold leading-tight text-fg hover:bg-surface-2";

const Icon = ({ children, green = false }: { children: ReactNode; green?: boolean }) => (
  <span className={`u-w-90 u-h-70 u-rounded-13 flex items-center justify-center ${green ? "bg-tile-green text-leaf" : "bg-tile text-accent"}`} aria-hidden>
    {children}
  </span>
);

const glyph = { className: "u-size-52", strokeWidth: 2.1 };

/** O que se faz em um toque, a qualquer hora: treinar, dizer como está (ou como dormiu, de manhã), registrar uma refeição, anotar, agendar e perguntar. */
export function QuickActionsCard({
  today,
  activeSessionId,
  todayPlanId,
  sleepMissing,
  defaults,
  googleConnected,
  mealSlot,
  assistant,
}: {
  today: string;
  activeSessionId: string | null;
  todayPlanId: string | null;
  sleepMissing: boolean;
  defaults: { bedtime: string; wakeTime: string };
  /** Com a Google Agenda ligada, o compromisso pode ir para lá também. */
  googleConnected: boolean;
  /** A refeição da vez, já escolhida no registro. */
  mealSlot: MealSlot;
  assistant: boolean;
}) {
  const dumbbell = (
    <Icon>
      <DumbbellIcon className="u-size-72" />
    </Icon>
  );
  return (
    <section aria-labelledby="acoes-titulo">
      <HomeTitle id="acoes-titulo" className="u-mb-36">
        Ações rápidas
      </HomeTitle>
      <ul className="u-gap-21 grid grid-cols-3">
        <li>
          {activeSessionId ? (
            <Link href={`/treino/sessao/${activeSessionId}`} className={`num ${tile}`}>
              {dumbbell}
              Continuar
            </Link>
          ) : (
            <StartWorkoutButton planId={todayPlanId} variant="ghost" className={tile} label="Treinar" icon={dumbbell} />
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
                  <Moon {...glyph} />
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
                  <HeartPulse {...glyph} />
                </Icon>
              }
            >
              <CheckinForm />
            </SheetButton>
          )}
        </li>
        <li>
          <RegisterMeal
            slot={mealSlot}
            today={today}
            variant="ghost"
            className={tile}
            label="Refeição"
            icon={
              <Icon green>
                <AppleIcon className="u-size-64" />
              </Icon>
            }
          />
        </li>
        <li>
          <SheetButton
            title="Nova tarefa"
            variant="ghost"
            className={tile}
            label="Tarefa"
            icon={
              <Icon>
                <ListPlus {...glyph} />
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
                <CalendarPlus {...glyph} />
              </Icon>
            }
          >
            <EventForm defaults={{ date: today, category: "pessoal" }} googleConnected={googleConnected} />
          </SheetButton>
        </li>
        {assistant && (
          <li>
            <Link href="/assistente" className={`num ${tile}`}>
              <Icon>
                <MessageCircle {...glyph} />
              </Icon>
              Assistente
            </Link>
          </li>
        )}
      </ul>
    </section>
  );
}
