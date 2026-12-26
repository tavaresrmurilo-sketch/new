import { ChevronRight, Download, HeartHandshake, TriangleAlert } from "lucide-react";
import type { Metadata } from "next";
import { logoutEverywhere } from "@/app/(app)/ajustes/actions";
import { DeleteAccountForm, PasswordForm } from "@/app/(app)/ajustes/_components/security-forms";
import { Badge } from "@/components/ui/badge";
import { Button, buttonClasses } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ActionButton } from "@/components/ui/confirm-button";
import { EmptyState } from "@/components/ui/empty-state";
import Link from "@/components/ui/link";
import { PageHeader, SectionTitle } from "@/components/ui/page-header";
import { needsEmailCode } from "@/lib/auth/identity";
import { getSession, requireUser } from "@/lib/auth/session";
import { linkedTeens } from "@/lib/family/service";
import { startUsingAppAction } from "./actions";
import { PrivacyNote } from "./_components/privacy-note";

export const metadata: Metadata = { title: "Início" };

const dateOnly = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: "America/Sao_Paulo" });

export default async function FamilyHomePage() {
  const user = await requireUser();
  const [teens, session] = await Promise.all([linkedTeens(user.id), getSession()]);
  const needsCode = session ? needsEmailCode(session) : false;
  return (
    <div>
      <PageHeader
        eyebrow="Painel da família"
        title="Família"
        subtitle="Para pais e responsáveis acompanharem a segurança da conta de um adolescente, com respeito à privacidade dele."
      />

      {teens.length === 0 ? (
        <Card>
          <EmptyState
            icon={<HeartHandshake />}
            title="Nenhuma conta vinculada"
            description="O vínculo começa pelo adolescente: em Ajustes › Família, ele envia um convite para o seu e-mail. Abra o link do convite com esta conta para vincular."
          />
        </Card>
      ) : (
        <ul className="grid gap-3">
          {teens.map((t) => (
            <li key={t.linkId}>
              <Link href={`/familia/${t.linkId}`} className="block rounded-[var(--radius-card)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                <Card className="flex items-center gap-4 px-4 py-4 transition-colors hover:border-line-strong">
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-accent-soft text-base font-bold text-accent-bright" aria-hidden>
                    {t.firstName.slice(0, 1).toUpperCase()}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-semibold text-fg">{t.firstName}</span>
                    <span className="block text-xs text-dim">
                      {t.age !== null ? `${t.age} anos · ` : ""}acompanhando desde {dateOnly.format(t.since)}
                    </span>
                  </span>
                  {t.deletionScheduledFor && (
                    <Badge tone="danger">
                      <TriangleAlert className="size-3.5" aria-hidden /> Exclusão em {dateOnly.format(t.deletionScheduledFor)}
                    </Badge>
                  )}
                  <ChevronRight className="size-4 shrink-0 text-dim" aria-hidden />
                </Card>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <SectionTitle>Privacidade</SectionTitle>
      <PrivacyNote />

      {user.kind === "responsavel" && (
        <>
          <SectionTitle>Sua conta</SectionTitle>
          <Card className="space-y-5 p-4 sm:p-6">
            <div>
              <p className="text-sm font-semibold text-fg">Também quero usar o app</p>
              <p className="mt-1 text-[13px] leading-relaxed text-muted">Configure o seu próprio perfil de treino, alimentação e rotina. O painel da família continua disponível.</p>
              <ActionButton action={startUsingAppAction} variant="secondary" size="sm" className="mt-3">
                Configurar meu perfil
              </ActionButton>
            </div>
            <div className="border-t border-line pt-4">
              <p className="text-sm font-semibold text-fg">Senha e aparelhos</p>
              <div className="mt-3 max-w-xl">
                <PasswordForm passwordSet={user.passwordSet} needsCode={needsCode} />
              </div>
              <form action={logoutEverywhere} className="mt-3">
                <Button type="submit" variant="quiet" size="sm">
                  Sair de todos os aparelhos
                </Button>
              </form>
            </div>
            <div className="border-t border-line pt-4">
              <p className="text-sm font-semibold text-fg">Seus dados</p>
              <p className="mt-1 text-[13px] leading-relaxed text-muted">Baixe uma cópia dos dados da sua conta (JSON).</p>
              <a href="/api/export" download className={buttonClasses("secondary", "sm", "mt-3")}>
                <Download className="size-4" aria-hidden /> Baixar meus dados
              </a>
            </div>
            <div className="border-t border-line pt-4">
              <p className="text-sm font-semibold text-fg">Excluir minha conta de responsável</p>
              <div className="mt-1 max-w-xl">
                <DeleteAccountForm passwordSet={user.passwordSet} needsCode={needsCode} confirmMessage="Excluir a sua conta de responsável? Isso não pode ser desfeito.">
                  Apaga o seu acesso e encerra os vínculos. A conta do adolescente continua, com as permissões como estão agora.
                </DeleteAccountForm>
              </div>
            </div>
          </Card>
        </>
      )}
    </div>
  );
}
