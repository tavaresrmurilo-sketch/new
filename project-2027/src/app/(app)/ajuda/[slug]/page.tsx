import { ArrowLeft, ArrowRight, Lightbulb, MessageSquarePlus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Card, CardBody } from "@/components/ui/card";
import { LinkButton } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { trackFeature } from "@/lib/activity";
import { getContext } from "@/lib/context";
import { HELP_ARTICLES, HELP_CATEGORIES, helpArticle } from "@/lib/help/content";

export async function generateMetadata({ params }: PageProps<"/ajuda/[slug]">): Promise<Metadata> {
  const article = helpArticle((await params).slug);
  return { title: article ? `${article.title} · Ajuda` : "Ajuda" };
}

export default async function HelpArticlePage({ params }: PageProps<"/ajuda/[slug]">) {
  const article = helpArticle((await params).slug);
  if (!article) notFound();
  const { user } = await getContext();
  await trackFeature(user.id, "ajuda");
  const related = HELP_ARTICLES.filter((a) => a.category === article.category && a.slug !== article.slug).slice(0, 3);

  return (
    <div className="mx-auto max-w-2xl">
      <Link href="/ajuda" className="-ml-2 mb-2 inline-flex min-h-10 items-center gap-1.5 rounded-xl px-2 text-sm font-medium text-muted hover:text-fg">
        <ArrowLeft className="size-4" /> Central de ajuda
      </Link>
      <PageHeader eyebrow={HELP_CATEGORIES[article.category]} title={article.title} subtitle={article.summary} />
      <Card>
        <CardBody className="pt-5">
          <h2 className="label-caps mb-3">Passo a passo</h2>
          <ol className="space-y-3">
            {article.steps.map((step, i) => (
              <li key={i} className="flex gap-3">
                <span className="num flex size-7 shrink-0 items-center justify-center rounded-full bg-accent-soft text-sm font-bold text-accent-bright">{i + 1}</span>
                <p className="pt-0.5 text-[15px] leading-relaxed text-fg">{step}</p>
              </li>
            ))}
          </ol>
          {article.tips && article.tips.length > 0 && (
            <div className="mt-5 space-y-2 rounded-2xl border border-line bg-surface-2 p-4">
              {article.tips.map((tip) => (
                <p key={tip} className="flex gap-2 text-sm leading-relaxed text-muted">
                  <Lightbulb className="mt-0.5 size-4 shrink-0 text-gold" aria-hidden />
                  {tip}
                </p>
              ))}
            </div>
          )}
          {article.action && (
            <LinkButton href={article.action.href} className="mt-5">
              {article.action.label} <ArrowRight className="size-4" />
            </LinkButton>
          )}
        </CardBody>
      </Card>

      {related.length > 0 && (
        <div className="mt-5">
          <h2 className="label-caps mb-2 px-1">Veja também</h2>
          <ul className="space-y-1">
            {related.map((a) => (
              <li key={a.slug}>
                <Link href={`/ajuda/${a.slug}`} className="block rounded-2xl px-3 py-2 text-[15px] font-medium text-fg hover:bg-surface-2">
                  {a.title}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-card border border-line bg-surface px-4 py-3">
        <p className="text-sm text-muted">Ainda precisa de ajuda?</p>
        <LinkButton href={`/ajuda/contato?assunto=${encodeURIComponent(article.title)}`} variant="secondary" size="sm">
          <MessageSquarePlus className="size-4" /> Falar com a equipe
        </LinkButton>
      </div>
    </div>
  );
}
