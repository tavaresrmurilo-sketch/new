import type { Metadata } from "next";
import Link from "next/link";
import { maskEmail, readPendingEmail } from "@/lib/auth/pending-email";
import { ResendPendingForm } from "../auth-forms";

export const metadata: Metadata = { title: "Confirme seu e-mail", robots: { index: false } };

export default async function CheckInboxPage({ searchParams }: { searchParams: Promise<{ envio?: string }> }) {
  const email = await readPendingEmail();
  const failed = (await searchParams).envio === "falhou";
  return (
    <div>
      <h1 className="num text-[40px] font-bold uppercase leading-none tracking-tight">Confira seu e-mail</h1>
      {failed ? (
        <div className="mt-4 space-y-1 rounded-2xl border border-warn/30 bg-warn/10 px-4 py-3 text-sm leading-relaxed text-fg" role="alert">
          <p className="font-semibold">Não conseguimos enviar o e-mail agora.</p>
          <p className="text-muted">O cadastro foi recebido. Toque em “Reenviar o link” em alguns minutos; se continuar sem chegar, tente de novo mais tarde.</p>
        </div>
      ) : (
        <p className="mt-3 text-base leading-relaxed text-muted">
          Enviamos um link para {email ? <strong className="text-fg">{maskEmail(email)}</strong> : "o seu e-mail"}. Abra o link para confirmar o endereço e continuar. Ele vale por 24 horas.
        </p>
      )}
      <ul className="mt-6 space-y-2 rounded-2xl border border-line bg-surface px-4 py-4 text-sm leading-relaxed text-muted">
        <li>• Não chegou em alguns minutos? Confira as pastas de spam e promoções.</li>
        <li>• Se este e-mail já tiver uma conta, você recebe um aviso com o caminho para entrar ou criar uma nova senha.</li>
      </ul>
      {email && (
        <div className="mt-6">
          <ResendPendingForm />
        </div>
      )}
      <p className="mt-8 text-center text-sm text-muted">
        Digitou errado?{" "}
        <Link href="/cadastro" className="font-semibold text-accent-bright underline decoration-accent-bright/40 underline-offset-2 hover:decoration-accent-bright">
          Usar outro e-mail
        </Link>
      </p>
    </div>
  );
}
