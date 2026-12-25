import { MailWarning, ShieldAlert, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { resendVerificationEmail } from "@/app/(app)/ajustes/actions";
import { ActionButton } from "@/components/ui/confirm-button";
import type { SessionUser } from "@/lib/auth/session";
import { emailAvailable } from "@/lib/email/send";

const deletionDate = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });

/** Avisos da conta no topo do app: exclusão pedida pelo responsável, e-mail a confirmar e autorização pendente. */
export function AccountNotices({ user }: { user: SessionUser }) {
  const mail = emailAvailable();
  const showEmail = mail && !user.emailVerified;
  const showGuardian = mail && user.guardianPending;
  const deletion = user.deletionScheduledFor;
  if (!showEmail && !showGuardian && !deletion) return null;
  return (
    <div className="mb-5 space-y-2" role="region" aria-label="Avisos da conta">
      {deletion && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-danger-line bg-danger-soft px-4 py-3">
          <TriangleAlert className="size-4 shrink-0 text-danger" aria-hidden />
          <p className="min-w-0 flex-1 text-sm text-fg">Seu responsável pediu a exclusão da conta: ela e os dados serão apagados em {deletionDate.format(deletion)}. Baixe seus dados antes, se quiser.</p>
          <Link href="/ajustes#familia" className="text-sm font-semibold text-accent-bright underline decoration-accent-bright/40 underline-offset-2 hover:decoration-accent-bright">
            Ver detalhes
          </Link>
        </div>
      )}
      {showEmail && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-warn-line bg-warn-soft px-4 py-3">
          <MailWarning className="size-4 shrink-0 text-warn" aria-hidden />
          <p className="min-w-0 flex-1 text-sm text-fg">Confirme seu e-mail pelo link que enviamos para proteger sua conta e poder recuperar a senha.</p>
          <ActionButton action={resendVerificationEmail} variant="secondary" size="sm">
            Reenviar link
          </ActionButton>
        </div>
      )}
      {showGuardian && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-3">
          <ShieldAlert className="size-4 shrink-0 text-accent-bright" aria-hidden />
          <p className="min-w-0 flex-1 text-sm text-fg">Aguardando a autorização do seu responsável pelo e-mail enviado a ele.</p>
          <Link href="/ajustes#responsavel" className="text-sm font-semibold text-accent-bright underline decoration-accent-bright/40 underline-offset-2 hover:decoration-accent-bright">
            Ver ou reenviar
          </Link>
        </div>
      )}
    </div>
  );
}
