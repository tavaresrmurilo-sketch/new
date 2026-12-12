import type { Metadata } from "next";
import Link from "next/link";
import { peekEmailToken } from "@/lib/auth/email-tokens";
import { ResetPasswordForm } from "../auth-forms";

export const metadata: Metadata = { title: "Criar nova senha", robots: { index: false } };

export default async function ResetPasswordPage({ searchParams }: PageProps<"/redefinir-senha">) {
  const token = (await searchParams).token;
  const valid = typeof token === "string" && (await peekEmailToken(token, "senha")) !== null;
  return (
    <div>
      <h1 className="num text-[40px] font-bold uppercase leading-none tracking-tight">Nova senha</h1>
      {valid ? (
        <>
          <p className="mt-3 text-base text-muted">Escolha uma senha nova para a sua conta.</p>
          <div className="mt-8">
            <ResetPasswordForm token={token as string} />
          </div>
        </>
      ) : (
        <div className="mt-6 space-y-4">
          <p className="rounded-2xl border border-line bg-surface px-4 py-3 text-sm leading-relaxed text-muted" role="status">
            Este link expirou ou já foi usado. Os links para criar uma nova senha valem por 1 hora e funcionam uma única vez.
          </p>
          <Link href="/recuperar-senha" className="font-semibold text-accent-bright underline decoration-accent-bright/40 underline-offset-2 hover:decoration-accent-bright">
            Pedir um novo link
          </Link>
        </div>
      )}
    </div>
  );
}
