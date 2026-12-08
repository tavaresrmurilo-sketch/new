import { ArrowLeft, MapPin, Pencil, Plus, Trash2 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ConfirmButton } from "@/components/ui/confirm-button";
import { EmptyState } from "@/components/ui/empty-state";
import { SheetButton } from "@/components/ui/sheet";
import { getContext } from "@/lib/context";
import { getCompetition, getDiveScores } from "@/lib/data/sports";
import { diffDays, formatDateBr } from "@/lib/dates";
import { COMPETITION_LEVELS, COMPETITION_STATUS, labelOf } from "@/lib/labels";
import { DIVE_EVENT_LABEL } from "@/lib/profile-defaults";
import { formatScore, parseDiveCode } from "@/lib/sports/dive";
import { isUuid } from "@/lib/validation";
import { deleteCompetition, deleteResult } from "../../actions";
import { CompetitionForm, ResultForm } from "../../_components/forms";
import { isMedal, MEDAL_LABEL, MedalDisc } from "../../_components/medal";

export const metadata: Metadata = { title: "Competição" };

export default async function CompetitionPage({ params }: PageProps<"/evolucao/competicoes/[id]">) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const { user, profile, today } = await getContext();
  const comp = await getCompetition(user.id, id);
  if (!comp) notFound();
  const dives = (await getDiveScores(user.id)).filter((d) => d.competitionId === comp.id);
  const days = diffDays(today, comp.startDate);
  const future = comp.startDate > today;

  return (
    <div className="mx-auto max-w-3xl">
      <Link href="/evolucao/competicoes" className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-fg">
        <ArrowLeft className="size-4" /> Competições
      </Link>
      <header className="mb-6">
        <div className="mb-2 flex flex-wrap gap-1.5">
          <Badge tone="accent">{labelOf(COMPETITION_LEVELS, comp.level)}</Badge>
          <Badge tone={comp.status === "cancelada" ? "danger" : comp.status === "concluida" ? "ok" : "neutral"}>{labelOf(COMPETITION_STATUS, comp.status)}</Badge>
          {future && comp.status !== "cancelada" && <Badge>{days === 1 ? "amanhã" : `em ${days} dias`}</Badge>}
        </div>
        <div className="flex items-start justify-between gap-3">
          <h1 className="num text-[32px] font-bold uppercase leading-[0.95] text-fg sm:text-[40px]">{comp.name}</h1>
          <SheetButton title="Editar competição" ariaLabel="Editar competição" icon={<Pencil className="size-4" />} variant="secondary" size="icon">
            <CompetitionForm today={today} defaults={{ id: comp.id, name: comp.name, location: comp.location, startDate: comp.startDate, endDate: comp.endDate, level: comp.level, status: comp.status, notes: comp.notes }} />
          </SheetButton>
        </div>
        <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
          <span>
            {formatDateBr(comp.startDate)}
            {comp.endDate && comp.endDate !== comp.startDate ? ` a ${formatDateBr(comp.endDate)}` : ""}
          </span>
          {comp.location && (
            <span className="inline-flex items-center gap-1">
              <MapPin className="size-3.5" /> {comp.location}
            </span>
          )}
        </p>
        {comp.notes && <p className="mt-3 whitespace-pre-line rounded-2xl bg-surface-2 px-4 py-3 text-sm leading-relaxed text-muted">{comp.notes}</p>}
      </header>

      <Card className="mb-4">
        <CardHeader
          label="Resultados"
          title={comp.results.length === 0 ? "Nenhum resultado ainda" : `${comp.results.length} ${comp.results.length === 1 ? "prova" : "provas"}`}
          action={
            <SheetButton title="Registrar resultado" label="Resultado" icon={<Plus className="size-3.5" />} variant="soft" size="sm">
              <ResultForm competitionId={comp.id} defaultEvent={profile.diveEvents[0]} />
            </SheetButton>
          }
        />
        <CardBody className="pt-2">
          {comp.results.length === 0 ? (
            <EmptyState compact title={future ? "A competição ainda não aconteceu" : "Registre como foi"} description="Prova, colocação, nota total e medalha. A nota total alimenta a comparação com os índices." />
          ) : (
            <ul className="divide-y divide-line">
              {comp.results.map((r) => (
                <li key={r.id} className="flex items-center gap-4 py-3.5">
                  {isMedal(r.medal) ? (
                    <MedalDisc type={r.medal} size={40} placement={r.placement} />
                  ) : (
                    <span className="num flex size-10 shrink-0 items-center justify-center rounded-2xl border border-line bg-surface-2 text-lg font-bold text-muted">
                      {r.placement ? `${r.placement}º` : "—"}
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-[15px] font-semibold text-fg">
                      {DIVE_EVENT_LABEL[r.event] ?? r.event}
                      {r.ageGroup && <span className="ml-1.5 text-xs font-normal text-muted">{r.ageGroup}</span>}
                    </p>
                    <p className="text-xs text-muted">
                      {r.placement ? `${r.placement}º lugar` : "Colocação não informada"}
                      {isMedal(r.medal) ? ` · ${MEDAL_LABEL[r.medal]}` : ""}
                    </p>
                    {r.notes && <p className="mt-1 text-xs text-dim">{r.notes}</p>}
                  </div>
                  {r.totalScore !== null && <p className="num shrink-0 text-2xl font-bold text-fg">{formatScore(r.totalScore)}</p>}
                  <ConfirmButton action={deleteResult.bind(null, r.id)} size="icon-sm" confirmLabel="Remover?" ariaLabel="Remover resultado">
                    <Trash2 className="size-4" />
                  </ConfirmButton>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>

      {dives.length > 0 && (
        <Card className="mb-4">
          <CardHeader label="Saltos nesta competição" title={`${dives.length} ${dives.length === 1 ? "salto" : "saltos"}`} href="/evolucao/saltos" hrefLabel="Saltos" />
          <CardBody className="pt-2">
            <ul className="divide-y divide-line">
              {dives.map((d) => (
                <li key={d.id} className="flex items-center gap-3 py-2.5">
                  <span className="num w-16 shrink-0 text-lg font-bold text-fg">{d.diveCode}</span>
                  <span className="min-w-0 flex-1 truncate text-xs text-muted">
                    {parseDiveCode(d.diveCode)?.description} · GD {formatScore(d.difficulty)}
                  </span>
                  <span className="num shrink-0 text-lg font-semibold text-fg">{formatScore(d.totalScore)}</span>
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
      )}

      <div className="mt-8 border-t border-line pt-5">
        <ConfirmButton action={deleteCompetition.bind(null, comp.id)} confirmLabel="Excluir competição e resultados?">
          Excluir competição
        </ConfirmButton>
      </div>
    </div>
  );
}
