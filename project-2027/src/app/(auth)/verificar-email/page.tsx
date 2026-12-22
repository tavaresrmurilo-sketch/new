import type { Metadata } from "next";
import { eq } from "drizzle-orm";
import Link from "next/link";
import { confirmationNeedsLogin } from "@/lib/auth/email-proof";
import { peekEmailToken } from "@/lib/auth/email-tokens";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { ConfirmEmailForm } from "../auth-forms";

export const metadata: Metadata = { title: "Confirmar e-mail", robots: { index: false } };

/**
 * O link do e-mail só abre esta página; a confirmação acontece no botão. Assim, verificadores de
 * links de provedores de e-mail (que abrem os links sozinhos) não gastam o link da pessoa.
 */
export default async function VerifyEmailPage({ searchParams }: PageProps<"/verificar-email">) {
  const token = (await searchParams).token;
  const pending = typeof token === "string" ? await peekEmailToken(token, "verificar") : null;
  const [account] = pending ? await db.select().from(users).where(eq(users.id, pending.userId)).limit(1) : [];
  const login = account ? await confirmationNeedsLogin(account) : false;
  return (
    <div>
      <h1 className="num text-[40px] font-bold uppercase leading-none tracking-tight">Confirmar e-mail</h1>
      {pending && login ? (
        <div className="mt-6 space-y-4">
          <p className="rounded-2xl border border-line bg-surface px-4 py-3 text-sm leading-relaxed text-muted" role="status">
            Para confirmar <strong className="text-fg">{pending.email}</strong>, entre na sua conta neste navegador. Depois, o botão de confirmação aparece aqui.
          </p>
          <Link href={`/entrar?next=${encodeURIComponent(`/verificar-email?token=${token as string}`)}`} className="font-semibold text-accent-bright underline decoration-accent-bright/40 underline-offset-2 hover:decoration-accent-bright">
            Entrar
          </Link>
        </div>
      ) : pending ? (
        <>
          <p className="mt-3 text-base leading-relaxed text-muted">Toque no botão para confirmar que <strong className="text-fg">{pending.email}</strong> é seu e entrar no app.</p>
          <div className="mt-8">
            <ConfirmEmailForm token={token as string} />
          </div>
        </>
      ) : (
        <div className="mt-6 space-y-4">
          <p className="rounded-2xl border border-line bg-surface px-4 py-3 text-sm leading-relaxed text-muted" role="status">
            Este link expirou ou já foi usado. Entre com seu e-mail e senha: se a conta ainda não estiver confirmada, enviamos um link novo.
          </p>
          <Link href="/entrar" className="font-semibold text-accent-bright underline decoration-accent-bright/40 underline-offset-2 hover:decoration-accent-bright">
            Ir para entrar
          </Link>
        </div>
      )}
    </div>
  );
}
