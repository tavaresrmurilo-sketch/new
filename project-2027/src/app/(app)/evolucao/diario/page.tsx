import { BookOpen, Pencil, Trash2 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { buttonClasses } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ConfirmButton } from "@/components/ui/confirm-button";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { SheetButton } from "@/components/ui/sheet";
import { getContext } from "@/lib/context";
import { getJournal } from "@/lib/data/sports";
import { capitalize, formatDateLong, formatMonthYear } from "@/lib/dates";
import { deleteJournal } from "../actions";
import { EvoNav } from "../_components/evo-nav";
import { JournalForm } from "../_components/forms";

export const metadata: Metadata = { title: "Diário de treino" };

/** Registros mostrados por vez: com um ano de diário, tudo de uma vez deixava a tela lenta no celular. */
const STEP = 40;
/** Registros que entram na conta dos atalhos por assunto (#). */
const TAG_SAMPLE = 200;

const MOOD = ["", "Pra baixo", "Desanimado", "Ok", "Bem", "Ótimo"];
const ENERGY = ["", "Sem energia", "Cansado", "Normal", "Disposto", "Elétrico"];

export default async function JournalPage({ searchParams }: PageProps<"/evolucao/diario">) {
  const sp = await searchParams;
  const { user, today } = await getContext();
  const tag = typeof sp.tag === "string" ? sp.tag : null;
  const shown = Math.min(5000, Math.max(STEP, Math.floor(Number(sp.n)) || STEP));
  const entries = await getJournal(user.id, tag ? 5000 : Math.max(TAG_SAMPLE, shown + 1));
  const matching = tag ? entries.filter((e) => e.tags.includes(tag)) : entries;
  const filtered = matching.slice(0, shown);
  const allTags = [...new Set(entries.slice(0, TAG_SAMPLE).flatMap((e) => e.tags))].slice(0, 16);
  const months = [...new Set(filtered.map((e) => e.date.slice(0, 7)))];
  const wroteToday = entries.some((e) => e.date === today);

  return (
    <div>
      <PageHeader eyebrow="Evolução" title="Diário" subtitle="Escrever sobre o seu dia ajuda a enxergar padrões, celebrar conquistas e ajustar a rotina." />
      <EvoNav />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-5">
          <CardHeader label={wroteToday ? "Mais um registro" : "Hoje"} title="Como foi o dia?" />
          <CardBody>
            <JournalForm today={today} />
          </CardBody>
        </Card>

        <div className="lg:col-span-7">
          {allTags.length > 0 && (
            <div className="no-scrollbar mb-4 flex gap-1.5 overflow-x-auto pb-1">
              <Link href="/evolucao/diario" className={tag ? "h-8 shrink-0 rounded-full bg-surface-3 px-3 text-xs font-semibold leading-8 text-muted" : "h-8 shrink-0 rounded-full bg-accent px-3 text-xs font-semibold leading-8 text-white"}>
                Todos
              </Link>
              {allTags.map((t) => (
                <Link
                  key={t}
                  href={`/evolucao/diario?tag=${encodeURIComponent(t)}`}
                  className={tag === t ? "h-8 shrink-0 rounded-full bg-accent px-3 text-xs font-semibold leading-8 text-white" : "h-8 shrink-0 rounded-full bg-surface-3 px-3 text-xs font-semibold leading-8 text-muted"}
                >
                  #{t}
                </Link>
              ))}
            </div>
          )}
          {filtered.length === 0 ? (
            <Card>
              <EmptyState icon={<BookOpen />} title="Diário em branco" description="Que tal começar hoje? Duas ou três frases já valem: o que treinou, como se sentiu e o que quer melhorar." />
            </Card>
          ) : (
            months.map((m) => (
              <section key={m} className="mb-6">
                <h2 className="label-caps mb-2">{capitalize(formatMonthYear(`${m}-01`))}</h2>
                <ul className="space-y-3">
                  {filtered
                    .filter((e) => e.date.startsWith(m))
                    .map((e) => (
                      <li key={e.id}>
                        <Card className="p-4 sm:p-5">
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <p className="text-xs font-medium text-muted">{capitalize(formatDateLong(e.date))}</p>
                              {e.title && <p className="mt-0.5 text-[16px] font-semibold text-fg">{e.title}</p>}
                            </div>
                            <div className="flex shrink-0 gap-1">
                              <SheetButton title="Editar registro" ariaLabel="Editar registro" icon={<Pencil className="size-4" />} variant="ghost" size="icon-sm">
                                <JournalForm today={today} defaults={{ id: e.id, date: e.date, title: e.title, content: e.content, mood: e.mood, energy: e.energy, tags: e.tags }} />
                              </SheetButton>
                              <ConfirmButton action={deleteJournal.bind(null, e.id)} size="icon-sm" confirmLabel="Excluir?" ariaLabel="Excluir registro">
                                <Trash2 className="size-4" />
                              </ConfirmButton>
                            </div>
                          </div>
                          <p className="mt-2 whitespace-pre-line text-[15px] leading-relaxed text-fg/90">{e.content}</p>
                          {(e.mood || e.energy || e.tags.length > 0) && (
                            <div className="mt-3 flex flex-wrap gap-1.5">
                              {e.mood && <Badge>Humor: {MOOD[e.mood]}</Badge>}
                              {e.energy && <Badge>Energia: {ENERGY[e.energy]}</Badge>}
                              {e.tags.map((t) => (
                                <Badge key={t} tone="accent">
                                  #{t}
                                </Badge>
                              ))}
                            </div>
                          )}
                        </Card>
                      </li>
                    ))}
                </ul>
              </section>
            ))
          )}
          {matching.length > shown && (
            <Link
              href={`/evolucao/diario?${new URLSearchParams({ ...(tag ? { tag } : {}), n: String(shown + STEP) })}`}
              scroll={false}
              className={buttonClasses("secondary", "md", "w-full")}
            >
              Mostrar registros mais antigos
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
