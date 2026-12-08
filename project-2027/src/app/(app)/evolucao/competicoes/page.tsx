import { CalendarDays, ChevronRight, MapPin, Plus, Trophy } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader, SectionTitle } from "@/components/ui/page-header";
import { SheetButton } from "@/components/ui/sheet";
import { getContext } from "@/lib/context";
import { getCompetitions, type CompetitionView } from "@/lib/data/sports";
import { diffDays, formatDateBr, formatDayMonth } from "@/lib/dates";
import { COMPETITION_LEVELS, COMPETITION_STATUS, labelOf } from "@/lib/labels";
import { DIVE_EVENT_LABEL } from "@/lib/profile-defaults";
import { formatScore } from "@/lib/sports/dive";
import { EvoNav } from "../_components/evo-nav";
import { CompetitionForm } from "../_components/forms";
import { isMedal, MedalDisc } from "../_components/medal";

export const metadata: Metadata = { title: "Competições" };

function CompetitionRow({ c, today }: { c: CompetitionView; today: string }) {
  const days = diffDays(today, c.startDate);
  const upcoming = c.startDate >= today && c.status !== "cancelada" && c.status !== "concluida";
  return (
    <Link href={`/evolucao/competicoes/${c.id}`} className="flex items-center gap-4 rounded-card border border-line bg-surface p-4 transition-colors hover:border-line-strong">
      <div className="flex w-14 shrink-0 flex-col items-center rounded-2xl border border-line bg-surface-2 py-2">
        <span className="num text-xl font-bold leading-none text-fg">{c.startDate.slice(8, 10)}</span>
        <span className="mt-0.5 text-[10px] font-semibold uppercase tracking-wider text-dim">{formatDayMonth(c.startDate).split(" ")[1]}</span>
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[15px] font-semibold text-fg">{c.name}</p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted">
          <span>{labelOf(COMPETITION_LEVELS, c.level)}</span>
          {c.location && (
            <span className="inline-flex items-center gap-1">
              <MapPin className="size-3" /> {c.location}
            </span>
          )}
          {c.startDate.slice(0, 4) !== today.slice(0, 4) && <span>{c.startDate.slice(0, 4)}</span>}
        </p>
        {c.results.length > 0 && (
          <p className="mt-1 truncate text-xs text-dim">
            {c.results.map((r) => `${DIVE_EVENT_LABEL[r.event] ?? r.event}${r.placement ? ` · ${r.placement}º` : ""}${r.totalScore !== null ? ` · ${formatScore(r.totalScore)}` : ""}`).join("  |  ")}
          </p>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {c.results.filter((r) => isMedal(r.medal)).slice(0, 3).map((r) => (isMedal(r.medal) ? <MedalDisc key={r.id} type={r.medal} size={22} placement={r.placement} /> : null))}
        {upcoming ? (
          <Badge tone="accent">{days === 0 ? "Hoje" : days === 1 ? "Amanhã" : `em ${days} dias`}</Badge>
        ) : (
          <Badge tone={c.status === "cancelada" ? "danger" : "neutral"}>{labelOf(COMPETITION_STATUS, c.status)}</Badge>
        )}
        <ChevronRight className="size-4 text-dim" />
      </div>
    </Link>
  );
}

export default async function CompetitionsPage() {
  const { user, today } = await getContext();
  const list = await getCompetitions(user.id);
  const upcoming = list.filter((c) => c.startDate >= today && c.status !== "concluida" && c.status !== "cancelada").sort((a, b) => a.startDate.localeCompare(b.startDate));
  const past = list.filter((c) => !upcoming.includes(c));
  const next = upcoming[0];

  return (
    <div>
      <PageHeader
        eyebrow="Evolução"
        title="Competições"
        subtitle="Calendário, resultados e medalhas. Registre cada prova para acompanhar sua evolução até 2027."
        actions={
          <SheetButton title="Nova competição" label="Nova" icon={<Plus className="size-4" />}>
            <CompetitionForm today={today} />
          </SheetButton>
        }
      />
      <EvoNav />

      {next && (
        <Link
          href={`/evolucao/competicoes/${next.id}`}
          className="mb-6 block overflow-hidden rounded-card border border-accent-line bg-[linear-gradient(135deg,rgb(47_124_255/0.25),rgb(47_124_255/0.03)_60%)] p-5"
        >
          <p className="label-caps flex items-center gap-2 text-accent-bright">
            <CalendarDays className="size-3.5" /> Próxima competição
          </p>
          <div className="mt-2 flex flex-wrap items-end justify-between gap-4">
            <div className="min-w-0">
              <p className="num text-[28px] font-bold uppercase leading-tight text-fg">{next.name}</p>
              <p className="mt-1 text-sm text-muted">
                {formatDateBr(next.startDate)}
                {next.endDate && next.endDate !== next.startDate ? ` a ${formatDateBr(next.endDate)}` : ""}
                {next.location ? ` · ${next.location}` : ""}
              </p>
            </div>
            <div className="text-right">
              <p className="num text-5xl font-bold leading-none text-fg">{diffDays(today, next.startDate)}</p>
              <p className="text-xs font-semibold uppercase tracking-wider text-muted">{diffDays(today, next.startDate) === 1 ? "dia" : "dias"}</p>
            </div>
          </div>
        </Link>
      )}

      {list.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Trophy />}
            title="Nenhuma competição cadastrada"
            description="Cadastre as competições que você já disputou (com resultados e medalhas) e as que estão no calendário de 2027."
          />
        </Card>
      ) : (
        <>
          {upcoming.length > 0 && (
            <>
              <SectionTitle className="mt-0">Calendário</SectionTitle>
              <ul className="space-y-2.5">
                {upcoming.map((c) => (
                  <li key={c.id}>
                    <CompetitionRow c={c} today={today} />
                  </li>
                ))}
              </ul>
            </>
          )}
          {past.length > 0 && (
            <>
              <SectionTitle>Histórico</SectionTitle>
              <ul className="space-y-2.5">
                {past.map((c) => (
                  <li key={c.id}>
                    <CompetitionRow c={c} today={today} />
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </div>
  );
}
