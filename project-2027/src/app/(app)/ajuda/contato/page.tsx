import { ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import { BackLink } from "@/components/ui/back-link";
import { Card, CardBody } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { isSupportArea, isSupportKind, SUPPORT_LIMITS } from "@/lib/support-options";
import { TicketForm } from "../_components/forms";

export const metadata: Metadata = { title: "Falar com a equipe" };

export default async function ContactPage({ searchParams }: PageProps<"/ajuda/contato">) {
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const kind = one(sp.tipo);
  const area = one(sp.area);
  return (
    <div className="mx-auto max-w-2xl">
      <BackLink href="/ajuda">Central de ajuda</BackLink>
      <PageHeader eyebrow="Suporte" title="Falar com a equipe" subtitle="Dúvidas, problemas, sugestões ou elogios. Você acompanha a resposta em Ajuda › Minhas solicitações." />
      <Card>
        <CardBody className="pt-4">
          <TicketForm defaultKind={isSupportKind(kind) ? kind : "duvida"} defaultSubject={one(sp.assunto).slice(0, SUPPORT_LIMITS.subjectMax)} defaultArea={isSupportArea(area) ? area : ""} />
        </CardBody>
      </Card>
      <p className="mt-4 flex gap-2 px-1 text-xs leading-relaxed text-dim">
        <ShieldCheck className="mt-0.5 size-3.5 shrink-0" aria-hidden />A equipe vê só o que você escrever aqui, além do seu nome, e-mail e plano. Seus treinos, refeições, sono e conversas com o
        assistente continuam privados.
      </p>
    </div>
  );
}
