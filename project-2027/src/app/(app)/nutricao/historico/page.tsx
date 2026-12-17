import { History } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { StatTile } from "@/components/charts/stat-tile";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { cn } from "@/lib/cn";
import { getContext } from "@/lib/context";
import { getMealsBetween } from "@/lib/data/nutrition";
import { addDays, capitalize, formatDateLong, relativeDayLabel } from "@/lib/dates";
import type { MealSlot } from "@/lib/db/schema";
import { MEAL_SLOTS, SLOT_LABEL } from "@/lib/nutrition/slots";
import { NutriNav } from "../_components/nutri-nav";

export const metadata: Metadata = { title: "Histórico de refeições" };

const PERIODS = [7, 30, 90] as const;
const STATUS: Record<string, { label: string; tone: "ok" | "neutral" | "accent" }> = {
  feita: { label: "Feita", tone: "ok" },
  pulada: { label: "Pulada", tone: "neutral" },
  planejada: { label: "Não marcada", tone: "accent" },
};

export default async function MealHistoryPage({ searchParams }: PageProps<"/nutricao/historico">) {
  const sp = await searchParams;
  const days = PERIODS.find((p) => String(p) === sp.dias) ?? 30;
  const { user, today } = await getContext();
  const start = addDays(today, -(days - 1));
  // Só o que já passou (o futuro fica no planejamento).
  const meals = (await getMealsBetween(user.id, start, today)).filter((m) => m.date <= today);
  const doneMeals = meals.filter((m) => m.status === "feita");
  const counts = new Map<string, { title: string; recipeId: string | null; n: number }>();
  for (const m of doneMeals) {
    const key = m.recipeId ?? m.title.toLowerCase();
    const prev = counts.get(key);
    counts.set(key, { title: m.title, recipeId: m.recipeId, n: (prev?.n ?? 0) + 1 });
  }
  const top = [...counts.values()].sort((a, b) => b.n - a.n || a.title.localeCompare(b.title, "pt-BR")).slice(0, 5);
  const byDay = new Map<string, typeof meals>();
  for (const m of [...meals].reverse()) byDay.set(m.date, [...(byDay.get(m.date) ?? []), m]);
  const slotOrder = (s: string) => MEAL_SLOTS.indexOf(s as MealSlot);

  return (
    <div>
      <PageHeader eyebrow="Alimentação" title="Histórico de refeições" subtitle="O que você planejou e comeu nos últimos dias. Só aparece o que você registrou." />
      <NutriNav />

      <nav aria-label="Período" className="mb-4 flex w-max gap-1 rounded-2xl border border-line bg-surface p-1">
        {PERIODS.map((p) => (
          <Link key={p} href={`/nutricao/historico?dias=${p}`} aria-current={p === days ? "page" : undefined} className={cn("rounded-xl px-4 py-2 text-sm font-semibold", p === days ? "bg-surface-3 text-fg" : "text-muted hover:text-fg")}>
            {p} dias
          </Link>
        ))}
      </nav>

      <div className="mb-4 grid grid-cols-3 gap-3">
        <StatTile label="Refeições feitas" value={doneMeals.length} />
        <StatTile label="Pratos diferentes" value={counts.size} />
        <StatTile label="Puladas" value={meals.filter((m) => m.status === "pulada").length} />
      </div>

      {top.length > 0 && (
        <Card className="mb-4">
          <CardHeader label="Preferidos" title="O que você mais comeu" />
          <CardBody className="pt-2">
            <ol className="space-y-1.5">
              {top.map((t) => (
                <li key={t.recipeId ?? t.title} className="flex items-center justify-between gap-3 text-[15px]">
                  {t.recipeId ? (
                    <Link href={`/nutricao/receitas/${t.recipeId}`} className="min-w-0 truncate font-medium text-fg hover:underline">
                      {t.title}
                    </Link>
                  ) : (
                    <span className="min-w-0 truncate font-medium text-fg">{t.title}</span>
                  )}
                  <span className="shrink-0 text-sm tabular-nums text-muted">{t.n}×</span>
                </li>
              ))}
            </ol>
          </CardBody>
        </Card>
      )}

      <Card>
        <CardHeader label="Dia a dia" title={`Últimos ${days} dias`} icon={<History className="size-3.5" />} />
        <CardBody className="pt-2">
          {byDay.size === 0 ? (
            <EmptyState title="Nenhuma refeição registrada" description="Planeje ou registre refeições na tela Alimentação para ver o histórico aqui." />
          ) : (
            <div className="space-y-4">
              {[...byDay.entries()]
                .sort((a, b) => b[0].localeCompare(a[0]))
                .map(([date, list]) => (
                  <section key={date} aria-label={formatDateLong(date)}>
                    <h3 className="label-caps mb-1">{["Hoje", "Ontem"].includes(relativeDayLabel(date, today)) ? relativeDayLabel(date, today) : capitalize(formatDateLong(date))}</h3>
                    <ul className="divide-y divide-line">
                      {list
                        .sort((a, b) => slotOrder(a.slot) - slotOrder(b.slot))
                        .map((m) => (
                          <li key={m.id} className="flex items-center gap-3 py-2">
                            <span className="w-28 shrink-0 text-xs text-dim">{SLOT_LABEL[m.slot as MealSlot] ?? m.slot}</span>
                            <span className={cn("min-w-0 flex-1 truncate text-[15px]", m.status === "pulada" ? "text-dim line-through" : "text-fg")}>{m.title}</span>
                            <Badge tone={STATUS[m.status]?.tone}>{STATUS[m.status]?.label ?? m.status}</Badge>
                          </li>
                        ))}
                    </ul>
                  </section>
                ))}
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
