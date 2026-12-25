import { Check, Pause, Pencil, Play, Plus, Target, Trash2 } from "lucide-react";
import type { Metadata } from "next";
import { Meter } from "@/components/charts/stat-tile";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { ActionButton, ConfirmButton } from "@/components/ui/confirm-button";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader, SectionTitle } from "@/components/ui/page-header";
import { SheetButton } from "@/components/ui/sheet";
import { getContext } from "@/lib/context";
import { getGoals } from "@/lib/data/sports";
import { diffDays, formatDateBr } from "@/lib/dates";
import { GOAL_CATEGORIES, labelOf } from "@/lib/labels";
import { deleteGoal, setGoalStatus } from "../actions";
import { EvoNav } from "../_components/evo-nav";
import { GoalForm, GoalProgressForm } from "../_components/forms";

export const metadata: Metadata = { title: "Metas" };

const fmt = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 2 });

export default async function GoalsPage() {
  const { user, today } = await getContext();
  const goals = await getGoals(user.id);
  const active = goals.filter((g) => g.status === "ativa");
  const paused = goals.filter((g) => g.status === "pausada");
  const completed = goals.filter((g) => g.status === "concluida");

  return (
    <div>
      <PageHeader
        eyebrow="Evolução"
        title="Metas"
        subtitle="Metas claras, com prazo e medida, transformam intenção em hábito. Comece pequeno e ajuste quando precisar."
        actions={
          <SheetButton title="Nova meta" label="Nova" icon={<Plus className="size-4" />}>
            <GoalForm />
          </SheetButton>
        }
      />
      <EvoNav />

      <div className="mb-6 grid grid-cols-3 gap-3">
        <div className="rounded-2xl border border-line bg-surface p-4">
          <p className="text-xs text-muted">Em andamento</p>
          <p className="num mt-1 text-3xl font-bold text-fg">{active.length}</p>
        </div>
        <div className="rounded-2xl border border-line bg-surface p-4">
          <p className="text-xs text-muted">Concluídas</p>
          <p className="num mt-1 text-3xl font-bold text-ok">{completed.length}</p>
        </div>
        <div className="rounded-2xl border border-line bg-surface p-4">
          <p className="text-xs text-muted">Pausadas</p>
          <p className="num mt-1 text-3xl font-bold text-fg">{paused.length}</p>
        </div>
      </div>

      {goals.length === 0 && (
        <Card>
          <EmptyState
            icon={<Target />}
            title="Defina suas primeiras metas"
            description="Ex.: treinar 3 vezes por semana, beber 2 litros de água por dia, correr 5 km sem parar, dormir antes das 23 h."
          />
        </Card>
      )}

      {active.length > 0 && (
        <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {active.map((g) => {
            const measurable = g.targetValue !== null && g.targetValue !== 0;
            const ratio = measurable && g.currentValue !== null ? g.currentValue / (g.targetValue as number) : 0;
            const daysLeft = g.targetDate ? diffDays(today, g.targetDate) : null;
            return (
              <li key={g.id}>
                <Card className="flex h-full flex-col p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <Badge tone="accent">{labelOf(GOAL_CATEGORIES, g.category)}</Badge>
                      <p className="mt-2 text-[17px] font-semibold leading-snug text-fg">{g.title}</p>
                    </div>
                    <SheetButton title="Editar meta" ariaLabel={`Editar ${g.title}`} icon={<Pencil className="size-4" />} variant="ghost" size="icon-sm">
                      <GoalForm defaults={{ id: g.id, title: g.title, description: g.description, category: g.category, targetValue: g.targetValue, currentValue: g.currentValue, unit: g.unit, targetDate: g.targetDate }} />
                    </SheetButton>
                  </div>
                  {g.description && <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-muted">{g.description}</p>}
                  {g.targetDate && (
                    <p className={daysLeft !== null && daysLeft < 0 ? "mt-2 text-xs font-semibold text-warn" : "mt-2 text-xs text-dim"}>
                      Prazo: {formatDateBr(g.targetDate)}
                      {daysLeft !== null && (daysLeft === 1 ? " · falta 1 dia" : daysLeft > 0 ? ` · faltam ${daysLeft} dias` : daysLeft === 0 ? " · é hoje" : " · prazo vencido")}
                    </p>
                  )}
                  {measurable && (
                    <div className="mt-4">
                      <div className="mb-1.5 flex items-baseline justify-between text-sm">
                        <span className="num text-xl font-bold text-fg">
                          {g.currentValue !== null ? fmt(g.currentValue) : "—"}
                          <span className="text-sm font-medium text-muted">
                            {" "}
                            / {fmt(g.targetValue as number)} {g.unit ?? ""}
                          </span>
                        </span>
                        <span className="text-xs font-semibold tabular-nums text-muted">{Math.round(Math.min(1, Math.max(0, ratio)) * 100)}%</span>
                      </div>
                      <Meter value={Math.max(0, ratio)} max={1} tone={ratio >= 1 ? "ok" : "accent"} label={`Progresso de ${g.title}`} />
                      <div className="mt-3">
                        <GoalProgressForm id={g.id} currentValue={g.currentValue} unit={g.unit} />
                      </div>
                    </div>
                  )}
                  <div className="mt-auto flex flex-wrap gap-2 pt-4">
                    <ActionButton action={setGoalStatus.bind(null, g.id, "concluida")} variant="soft" size="sm">
                      <Check className="size-3.5" /> Concluir
                    </ActionButton>
                    <ActionButton action={setGoalStatus.bind(null, g.id, "pausada")} variant="ghost" size="sm">
                      <Pause className="size-3.5" /> Pausar
                    </ActionButton>
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      )}

      {paused.length > 0 && (
        <>
          <SectionTitle>Pausadas</SectionTitle>
          <ul className="space-y-2">
            {paused.map((g) => (
              <li key={g.id} className="flex items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-3">
                <p className="min-w-0 flex-1 truncate text-sm text-muted">{g.title}</p>
                <ActionButton action={setGoalStatus.bind(null, g.id, "ativa")} variant="ghost" size="sm">
                  <Play className="size-3.5" /> Retomar
                </ActionButton>
                <ConfirmButton action={deleteGoal.bind(null, g.id)} size="icon-sm" confirmLabel="Excluir?" ariaLabel={`Excluir ${g.title}`}>
                  <Trash2 className="size-4" />
                </ConfirmButton>
              </li>
            ))}
          </ul>
        </>
      )}

      {completed.length > 0 && (
        <>
          <SectionTitle>Conquistadas</SectionTitle>
          <ul className="space-y-2">
            {completed.map((g) => (
              <li key={g.id} className="flex items-center gap-3 rounded-2xl border border-leaf-line bg-ok-soft px-4 py-3">
                <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-ok-soft text-ok">
                  <Check className="size-4" strokeWidth={3} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-fg">{g.title}</p>
                  {g.completedAt && <p className="text-[11px] text-dim">Concluída em {new Intl.DateTimeFormat("pt-BR", { dateStyle: "short" }).format(g.completedAt)}</p>}
                </div>
                <ActionButton action={setGoalStatus.bind(null, g.id, "ativa")} variant="ghost" size="sm">
                  Reabrir
                </ActionButton>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
