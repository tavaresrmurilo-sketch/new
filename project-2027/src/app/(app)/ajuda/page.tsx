import { Check, ChevronRight, LifeBuoy, MessageSquarePlus, Search } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { LinkButton } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { cn } from "@/lib/cn";
import { getContext } from "@/lib/context";
import { HELP_ARTICLES, HELP_CATEGORIES, HELP_FAQ, searchHelp, type HelpCategory } from "@/lib/help/content";
import { publicNews } from "@/lib/admin/releases";
import { firstSteps, getRating, listTickets } from "@/lib/support";
import { RatingForm } from "./_components/forms";

export const metadata: Metadata = { title: "Ajuda" };

function ArticleLink({ slug, title, summary }: { slug: string; title: string; summary: string }) {
  return (
    <Link href={`/ajuda/${slug}`} className="flex items-center gap-3 rounded-2xl px-2 py-2.5 transition-colors hover:bg-surface-2">
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-semibold text-fg">{title}</span>
        <span className="mt-0.5 block text-xs leading-relaxed text-muted">{summary}</span>
      </span>
      <ChevronRight className="size-4 shrink-0 text-dim" aria-hidden />
    </Link>
  );
}

function Faq({ items }: { items: Array<{ q: string; a: string }> }) {
  return (
    <div className="divide-y divide-line">
      {items.map((f) => (
        <details key={f.q} className="group py-1">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 py-2 text-[15px] font-medium text-fg [&::-webkit-details-marker]:hidden">
            {f.q}
            <ChevronRight className="size-4 shrink-0 text-dim transition-transform group-open:rotate-90" aria-hidden />
          </summary>
          <p className="pb-3 text-sm leading-relaxed text-muted">{f.a}</p>
        </details>
      ))}
    </div>
  );
}

export default async function HelpPage({ searchParams }: PageProps<"/ajuda">) {
  const sp = await searchParams;
  const q = (Array.isArray(sp.q) ? sp.q[0] : sp.q)?.trim().slice(0, 80) ?? "";
  const { user } = await getContext();
  const [steps, tickets, rating, news] = await Promise.all([firstSteps(user.id), listTickets(user.id), getRating(user.id), publicNews(3)]);
  const results = q ? searchHelp(q) : null;
  const doneCount = steps.filter((s) => s.done).length;
  const waiting = tickets.filter((t) => t.status === "respondido").length;

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader eyebrow="Ajuda" title="Central de ajuda" subtitle="Passo a passo de cada função, perguntas frequentes e contato com a equipe." />

      <form action="/ajuda" role="search" className="mb-5 flex gap-2">
        <label htmlFor="help-q" className="sr-only">
          Buscar na ajuda
        </label>
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-dim" aria-hidden />
          <input
            id="help-q"
            name="q"
            type="search"
            defaultValue={q}
            maxLength={80}
            placeholder="Ex.: importar ficha, notificações no iPhone"
            className="h-12 w-full rounded-2xl border border-line bg-surface pl-10 pr-3 text-base text-fg placeholder:text-dim focus:border-accent focus:outline-none"
          />
        </div>
        <button type="submit" className="h-12 rounded-2xl bg-surface-3 px-4 text-sm font-semibold text-fg hover:bg-surface-4">
          Buscar
        </button>
      </form>

      {results ? (
        <Card>
          <CardHeader label="Busca" title={`Resultados para “${q}”`} />
          <CardBody>
            {results.articles.length === 0 && results.faq.length === 0 ? (
              <div className="space-y-3 text-sm text-muted">
                <p>Nada encontrado. Tente outras palavras ou fale com a equipe.</p>
                <LinkButton href={`/ajuda/contato?assunto=${encodeURIComponent(q)}`} variant="secondary" size="sm">
                  <MessageSquarePlus className="size-4" /> Perguntar à equipe
                </LinkButton>
              </div>
            ) : (
              <div className="space-y-4">
                {results.articles.length > 0 && (
                  <div className="-mx-2">
                    {results.articles.map((a) => (
                      <ArticleLink key={a.slug} {...a} />
                    ))}
                  </div>
                )}
                {results.faq.length > 0 && <Faq items={results.faq} />}
              </div>
            )}
            <Link href="/ajuda" className="mt-4 inline-block text-sm font-semibold text-accent-bright hover:underline">
              Ver toda a ajuda
            </Link>
          </CardBody>
        </Card>
      ) : (
        <div className="space-y-4">
          <Card id="primeiros-passos" className="scroll-mt-24">
            <CardHeader label="Tutorial" title="Primeiros passos" />
            <CardBody>
              <div className="mb-3 flex items-center gap-3">
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface-3" role="progressbar" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={doneCount} aria-label="Primeiros passos concluídos">
                  <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${(doneCount / steps.length) * 100}%` }} />
                </div>
                <span className="num text-sm font-bold tabular-nums text-fg">
                  {doneCount} de {steps.length}
                </span>
              </div>
              <ol className="divide-y divide-line">
                {steps.map((s) => (
                  <li key={s.key} className="flex items-center gap-3 py-2.5" data-step={s.key} data-done={s.done ? "sim" : "nao"}>
                    <span className={cn("flex size-7 shrink-0 items-center justify-center rounded-full border", s.done ? "border-ok bg-ok text-bg" : "border-line-strong text-transparent")}>
                      <Check className="size-4" aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={cn("block text-[15px] font-semibold", s.done ? "text-muted line-through decoration-1" : "text-fg")}>
                        {s.title}
                        <span className="sr-only">{s.done ? " (feito)" : " (a fazer)"}</span>
                      </span>
                      <span className="block text-xs text-muted">
                        {s.description}{" "}
                        <Link href={`/ajuda/${s.article}`} className="font-semibold text-accent-bright hover:underline">
                          Como fazer
                        </Link>
                      </span>
                    </span>
                    {!s.done && (
                      <LinkButton href={s.href} variant="secondary" size="sm" className="shrink-0">
                        {s.cta}
                      </LinkButton>
                    )}
                  </li>
                ))}
              </ol>
              {doneCount === steps.length && <p className="mt-3 text-sm font-semibold text-ok">Tudo pronto! Você já conhece o essencial do app.</p>}
            </CardBody>
          </Card>

          <Card>
            <CardHeader label="Passo a passo" title="Como fazer" />
            <CardBody className="space-y-5">
              {(Object.keys(HELP_CATEGORIES) as HelpCategory[]).map((c) => (
                <section key={c} aria-labelledby={`cat-${c}`}>
                  <h3 id={`cat-${c}`} className="label-caps mb-1">
                    {HELP_CATEGORIES[c]}
                  </h3>
                  <div className="-mx-2">
                    {HELP_ARTICLES.filter((a) => a.category === c).map((a) => (
                      <ArticleLink key={a.slug} {...a} />
                    ))}
                  </div>
                </section>
              ))}
            </CardBody>
          </Card>

          <Card>
            <CardHeader label="Dúvidas" title="Perguntas frequentes" />
            <CardBody>
              <Faq items={HELP_FAQ} />
            </CardBody>
          </Card>
        </div>
      )}

      {news.length > 0 && (
        <Card className="mt-4">
          <CardHeader label="Novidades" title="O que mudou no app" />
          <CardBody>
            <ul className="space-y-3">
              {news.map((n) => (
                <li key={n.version} className="text-sm">
                  <p className="text-xs text-dim">{n.liveAt ? new Intl.DateTimeFormat("pt-BR", { dateStyle: "long", timeZone: "America/Sao_Paulo" }).format(n.liveAt) : ""}</p>
                  <p className="whitespace-pre-line leading-relaxed text-fg">{n.notes}</p>
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
      )}

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader label="Suporte" title="Fale com a equipe" icon={<LifeBuoy className="size-3.5" />} />
          <CardBody className="space-y-3">
            <p className="text-sm leading-relaxed text-muted">Dúvidas, problemas, sugestões de função ou elogios. A resposta chega aqui e na central de notificações.</p>
            <div className="flex flex-wrap gap-2">
              <LinkButton href="/ajuda/contato" size="sm">
                <MessageSquarePlus className="size-4" /> Nova solicitação
              </LinkButton>
              <LinkButton href="/ajuda/solicitacoes" variant="secondary" size="sm">
                Minhas solicitações{tickets.length ? ` (${tickets.length})` : ""}
              </LinkButton>
            </div>
            {waiting > 0 && <p className="text-xs font-semibold text-accent-bright">{waiting === 1 ? "1 solicitação respondida" : `${waiting} solicitações respondidas`}: confira em Minhas solicitações.</p>}
          </CardBody>
        </Card>
        <Card>
          <CardHeader label="Opcional" title="Avalie o PROJECT 2027" />
          <CardBody>
            <p className="mb-3 text-sm leading-relaxed text-muted">Sua opinião ajuda a melhorar o app. É voluntária e você pode mudar quando quiser.</p>
            <RatingForm current={rating} />
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
