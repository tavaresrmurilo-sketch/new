import { eq } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { peekFamilyInvite } from "@/lib/family/service";
import { maskGuardianEmail } from "@/lib/family/rules";
import { AcceptInviteForm, GuardianSignupForm } from "./forms";

export const metadata: Metadata = { title: "Painel da família", robots: { index: false } };

/**
 * Convite do painel da família, aberto pelo link enviado ao e-mail do responsável. Só vale para
 * uma conta com esse mesmo e-mail: cria a conta de responsável ou vincula a que já existe.
 */
export default async function FamilyInvitePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const token = (await searchParams).token;
  const invite = typeof token === "string" ? await peekFamilyInvite(token) : null;
  if (!invite || typeof token !== "string") {
    return (
      <div>
        <h1 className="num text-[38px] font-bold uppercase leading-none tracking-tight">Painel da família</h1>
        <p className="mt-6 rounded-2xl border border-line bg-surface px-4 py-3 text-sm leading-relaxed text-muted" role="status">
          Este convite expirou ou já foi usado. Peça para o adolescente enviar um novo pelo app (Ajustes › Família).
        </p>
      </div>
    );
  }
  const session = await getSession();
  const [existing] = session ? [] : await db.select({ id: users.id }).from(users).where(eq(users.email, invite.email)).limit(1);
  const back = `/responsavel/vincular?token=${encodeURIComponent(token)}`;
  return (
    <div>
      <h1 className="num text-[38px] font-bold uppercase leading-none tracking-tight">Painel da família</h1>
      <p className="mt-3 text-base leading-relaxed text-muted">
        Acompanhe a conta de <strong className="text-fg">{invite.teenFirstName}</strong> no PROJECT 2027.
      </p>
      <div className="mt-5 space-y-2 rounded-2xl border border-line bg-surface px-4 py-4 text-sm leading-relaxed text-muted">
        <p className="font-semibold text-fg">No painel você pode</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>liberar ou desligar o compartilhamento com profissionais, o Google Agenda e compras;</li>
          <li>revogar acessos de profissionais e desconectar integrações;</li>
          <li>ver o tempo total de uso por dia e definir um aviso de tempo;</li>
          <li>pedir a exclusão da conta e dos dados.</li>
        </ul>
        <p>
          Para respeitar a privacidade de {invite.teenFirstName}, o painel <strong className="text-fg">não mostra</strong> conversas, diário, refeições, treinos nem sono. Ele é avisado do que
          for alterado.
        </p>
      </div>
      <div className="mt-6">
        {session ? (
          session.user.email.toLowerCase() === invite.email ? (
            <AcceptInviteForm token={token} />
          ) : (
            <p className="rounded-2xl border border-warn/40 bg-warn/10 px-4 py-3 text-sm leading-relaxed text-fg" role="alert">
              Você entrou com outra conta. Este convite é para {maskGuardianEmail(invite.email)}: saia e entre com a conta desse e-mail, ou abra o link em outro navegador.
            </p>
          )
        ) : existing ? (
          <p className="rounded-2xl border border-line bg-surface px-4 py-3 text-sm leading-relaxed text-muted">
            Já existe uma conta com {maskGuardianEmail(invite.email)}.{" "}
            <Link href={`/entrar?next=${encodeURIComponent(back)}`} className="font-semibold text-accent-bright underline-offset-2 hover:underline">
              Entre com ela para vincular
            </Link>
            .
          </p>
        ) : (
          <GuardianSignupForm token={token} email={invite.email} />
        )}
      </div>
    </div>
  );
}
