import type { Metadata } from "next";
import Link from "next/link";
import { emailAvailable } from "@/lib/email/send";
import { privacyContact } from "@/lib/env";
import { ResetRequestForm } from "../auth-forms";

export const metadata: Metadata = { title: "Esqueci minha senha" };

export default function ResetRequestPage() {
  const available = emailAvailable();
  const contact = privacyContact();
  return (
    <div>
      <h1 className="num text-[40px] font-bold uppercase leading-none tracking-tight">Esqueci minha senha</h1>
      {available ? (
        <>
          <p className="mt-3 text-base leading-relaxed text-muted">Informe o e-mail da sua conta. Enviaremos um link para você criar uma nova senha.</p>
          <div className="mt-8">
            <ResetRequestForm />
          </div>
        </>
      ) : (
        <div className="mt-6 space-y-3 rounded-2xl border border-line bg-surface px-4 py-4 text-sm leading-relaxed text-muted" role="status">
          <p className="font-semibold text-fg">A recuperação por e-mail ainda não está ativa neste servidor.</p>
          <p>
            Se você entra com o Google, use “Continuar com Google” na tela de entrada.
            {contact ? ` Para recuperar o acesso de outra forma, fale com o suporte: ${contact}.` : " Para recuperar o acesso de outra forma, fale com o responsável pelo app."}
          </p>
        </div>
      )}
      <p className="mt-8 text-center text-sm text-muted">
        Lembrou?{" "}
        <Link href="/entrar" className="font-semibold text-accent-bright underline decoration-accent-bright/40 underline-offset-2 hover:decoration-accent-bright">
          Voltar para entrar
        </Link>
      </p>
    </div>
  );
}
