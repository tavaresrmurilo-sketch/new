import { Medal } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { getContext } from "@/lib/context";
import { getCompetitions, medalCounts } from "@/lib/data/sports";
import { formatDateBr } from "@/lib/dates";
import { DIVE_EVENT_LABEL } from "@/lib/profile-defaults";
import { formatScore } from "@/lib/sports/dive";
import { EvoNav } from "../_components/evo-nav";
import { isMedal, MEDAL_LABEL, MedalDisc, type MedalType } from "../_components/medal";

export const metadata: Metadata = { title: "Medalhas" };

const ORDER: Record<MedalType, number> = { ouro: 0, prata: 1, bronze: 2 };

export default async function MedalsPage() {
  const { user } = await getContext();
  const competitions = await getCompetitions(user.id);
  const counts = medalCounts(competitions);
  const medals = competitions
    .flatMap((c) => c.results.filter((r) => isMedal(r.medal)).map((r) => ({ ...r, medal: r.medal as MedalType, competition: c })))
    .sort((a, b) => b.competition.startDate.localeCompare(a.competition.startDate) || ORDER[a.medal] - ORDER[b.medal]);
  const years = [...new Set(medals.map((m) => m.competition.startDate.slice(0, 4)))];
  const total = counts.ouro + counts.prata + counts.bronze;

  return (
    <div>
      <PageHeader eyebrow="Evolução" title="Medalhas" subtitle="Cada pódio conquistado. As medalhas vêm dos resultados registrados nas competições." />
      <EvoNav />

      <div className="mb-8 grid grid-cols-3 gap-3">
        {(["ouro", "prata", "bronze"] as const).map((m) => (
          <div key={m} className="flex flex-col items-center rounded-card border border-line bg-surface px-3 py-5">
            <MedalDisc type={m} size={44} />
            <p className="num mt-3 text-4xl font-bold leading-none text-fg">{counts[m]}</p>
            <p className="mt-1 text-xs font-semibold uppercase tracking-wider text-muted">{MEDAL_LABEL[m]}</p>
          </div>
        ))}
      </div>

      {total === 0 ? (
        <Card>
          <EmptyState
            icon={<Medal />}
            title="A galeria está esperando"
            description="Ao registrar um resultado com medalha em uma competição, ele aparece aqui. As de 2027 vêm aí!"
          />
          <div className="-mt-6 pb-8 text-center">
            <Link href="/evolucao/competicoes" className="text-sm font-semibold text-accent-bright hover:underline">
              Ir para competições
            </Link>
          </div>
        </Card>
      ) : (
        years.map((year) => (
          <section key={year} className="mb-8">
            <h2 className="num mb-3 text-2xl font-bold text-fg">{year}</h2>
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {medals
                .filter((m) => m.competition.startDate.startsWith(year))
                .map((m) => (
                  <li key={m.id}>
                    <Link
                      href={`/evolucao/competicoes/${m.competition.id}`}
                      className="flex h-full flex-col items-center rounded-card border border-line bg-[radial-gradient(circle_at_50%_0%,rgb(255_255_255/0.06),transparent_60%)] px-3 pb-4 pt-5 text-center transition-colors hover:border-line-strong"
                    >
                      <MedalDisc type={m.medal} size={56} placement={m.placement} />
                      <p className="mt-3 text-[13px] font-semibold leading-snug text-fg">{DIVE_EVENT_LABEL[m.event] ?? m.event}</p>
                      <p className="mt-1 line-clamp-2 text-xs text-muted">{m.competition.name}</p>
                      <p className="mt-1 text-[11px] text-dim">
                        {formatDateBr(m.competition.startDate)}
                        {m.totalScore !== null ? ` · ${formatScore(m.totalScore)} pts` : ""}
                      </p>
                    </Link>
                  </li>
                ))}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}
