import { CheckCircle2, ExternalLink, Flag, Pencil, Plus, Trash2 } from "lucide-react";
import type { Metadata } from "next";
import { Meter } from "@/components/charts/stat-tile";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { ConfirmButton } from "@/components/ui/confirm-button";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { SheetButton } from "@/components/ui/sheet";
import { getContext } from "@/lib/context";
import { bestCompetitionTotals, getCompetitions, getStandards } from "@/lib/data/sports";
import { diffDays, formatDateBr } from "@/lib/dates";
import { DIVE_EVENT_LABEL } from "@/lib/profile-defaults";
import { formatScore } from "@/lib/sports/dive";
import { deleteStandard } from "../actions";
import { EvoNav } from "../_components/evo-nav";
import { StandardForm } from "../_components/forms";

export const metadata: Metadata = { title: "Índices" };

function isUrl(value: string | null): value is string {
  return Boolean(value && /^https?:\/\/[^\s]+$/i.test(value));
}

export default async function StandardsPage() {
  const { user, profile, today } = await getContext();
  const [standards, competitions] = await Promise.all([getStandards(user.id), getCompetitions(user.id)]);
  // Só notas obtidas a partir do início da validade contam para o índice.
  const totalsFor = (validFrom: string | null) => bestCompetitionTotals(validFrom ? competitions.filter((c) => c.startDate >= validFrom) : competitions);

  return (
    <div>
      <PageHeader
        eyebrow="Evolução"
        title="Índices"
        subtitle="Cadastre os índices oficiais das competições que você quer disputar. O app compara com as suas melhores notas em competição."
        actions={
          <SheetButton title="Novo índice" label="Novo" icon={<Plus className="size-4" />}>
            <StandardForm defaultEvent={profile.diveEvents[0]} />
          </SheetButton>
        }
      />
      <EvoNav />

      <p className="mb-5 rounded-2xl border border-line bg-surface px-4 py-3 text-xs leading-relaxed text-muted">
        Os índices mudam a cada ciclo e são definidos pelas entidades (CBDA, World Aquatics, confederações continentais). O PROJECT 2027 não traz valores prontos: copie os números do documento oficial e
        guarde o link da fonte. Confirme sempre com seu técnico.
      </p>

      {standards.length === 0 ? (
        <Card>
          <EmptyState icon={<Flag />} title="Nenhum índice cadastrado" description="Cadastre o índice exigido em cada prova para saber quanto falta para alcançá-lo." />
        </Card>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {standards.map((s) => {
            const best = totalsFor(s.validFrom).get(s.event);
            const reached = best ? best.total >= s.requiredScore : false;
            const gap = best ? s.requiredScore - best.total : null;
            const daysLeft = s.deadline ? diffDays(today, s.deadline) : null;
            return (
              <li key={s.id}>
                <Card className={reached ? "h-full border-ok/40 p-5" : "h-full p-5"}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap gap-1.5">
                        <Badge tone="accent">{DIVE_EVENT_LABEL[s.event] ?? s.event}</Badge>
                        {s.ageGroup && <Badge>{s.ageGroup}</Badge>}
                        {reached && <Badge tone="ok">Alcançado</Badge>}
                      </div>
                      <p className="mt-2 text-[16px] font-semibold leading-snug text-fg">{s.competition}</p>
                    </div>
                    <div className="flex shrink-0 gap-1">
                      <SheetButton title="Editar índice" ariaLabel="Editar índice" icon={<Pencil className="size-4" />} variant="ghost" size="icon-sm">
                        <StandardForm defaults={{ id: s.id, competition: s.competition, event: s.event, ageGroup: s.ageGroup, requiredScore: s.requiredScore, validFrom: s.validFrom, deadline: s.deadline, source: s.source, notes: s.notes }} />
                      </SheetButton>
                      <ConfirmButton action={deleteStandard.bind(null, s.id)} size="icon-sm" confirmLabel="Excluir?" ariaLabel="Excluir índice">
                        <Trash2 className="size-4" />
                      </ConfirmButton>
                    </div>
                  </div>

                  <div className="mt-4 grid grid-cols-2 gap-3">
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-dim">Índice</p>
                      <p className="num text-3xl font-bold text-fg">{formatScore(s.requiredScore)}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-dim">Sua melhor</p>
                      <p className={reached ? "num text-3xl font-bold text-ok" : "num text-3xl font-bold text-fg"}>{best ? formatScore(best.total) : "—"}</p>
                    </div>
                  </div>
                  <Meter className="mt-3" value={best?.total ?? 0} max={s.requiredScore} tone={reached ? "ok" : "accent"} label={`Progresso para o índice ${s.competition}`} />
                  <p className="mt-2 text-sm">
                    {reached ? (
                      <span className="inline-flex items-center gap-1.5 font-semibold text-ok">
                        <CheckCircle2 className="size-4" /> Índice alcançado em {best?.competition}
                      </span>
                    ) : gap !== null ? (
                      <span className="text-muted">
                        Faltam <span className="font-semibold text-fg">{formatScore(gap)} pontos</span> ({best?.competition})
                      </span>
                    ) : (
                      <span className="text-muted">Registre resultados de competição nesta prova para comparar.</span>
                    )}
                  </p>
                  <div className="mt-3 space-y-1 border-t border-line pt-3 text-xs text-dim">
                    {s.deadline && (
                      <p className={daysLeft !== null && daysLeft < 0 ? "text-warn" : undefined}>
                        Prazo: {formatDateBr(s.deadline)}
                        {daysLeft !== null && (daysLeft > 0 ? ` · faltam ${daysLeft} dias` : daysLeft === 0 ? " · termina hoje" : " · encerrado")}
                      </p>
                    )}
                    {s.validFrom && <p>Vale para notas a partir de {formatDateBr(s.validFrom)}</p>}
                    {s.source &&
                      (isUrl(s.source) ? (
                        <a href={s.source} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-accent-bright hover:underline">
                          Fonte oficial <ExternalLink className="size-3" />
                        </a>
                      ) : (
                        <p>Fonte: {s.source}</p>
                      ))}
                    {s.notes && <p className="whitespace-pre-line">{s.notes}</p>}
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
