import { MailWarning, ShieldAlert } from "lucide-react";
import Link from "next/link";
import { resendVerificationEmail } from "@/app/(app)/ajustes/actions";
import { ActionButton } from "@/components/ui/confirm-button";
import type { SessionUser } from "@/lib/auth/session";
import { emailAvailable } from "@/lib/email/send";

/** Avisos da conta no topo do app: e-mail a confirmar e autorização do responsável pendente. */
export function AccountNotices({ user }: { user: SessionUser }) {
  if (!emailAvailable()) return null;
  const showEmail = !user.emailVerified;
  const showGuardian = user.guardianPending;
  if (!showEmail && !showGuardian) return null;
  return (
    <div className="mb-5 space-y-2" role="region" aria-label="Avisos da conta">
      {showEmail && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-warn/30 bg-warn/10 px-4 py-3">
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
