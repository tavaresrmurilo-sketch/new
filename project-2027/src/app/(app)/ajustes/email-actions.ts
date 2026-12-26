"use server";

import { redirect } from "next/navigation";
import { done, fail, type ActionResult } from "@/lib/actions";
import { getSession } from "@/lib/auth/session";
import { emailAvailable } from "@/lib/email/send";

// Num arquivo só seu: o aviso no topo do app usa esta ação, e junto com as outras de Ajustes ela fazia toda tela
// carregar também a IA, a agenda do Google e os cupons a cada vez que o servidor liga.

/** Manda de novo o link que confirma o e-mail da conta. */
export async function resendVerificationEmail(): Promise<ActionResult> {
  const session = await getSession();
  if (!session) redirect("/entrar");
  if (!emailAvailable()) return fail("O envio de e-mails não está disponível no momento.");
  if (session.user.emailVerified) return done("Seu e-mail já está confirmado.");
  const { sendFailureMessage, sendVerification } = await import("@/lib/auth/account-email");
  const result = await sendVerification({ id: session.user.id, email: session.user.email, name: session.user.name });
  if (!result.ok) {
    return fail(result.reason === "rate_limited" ? "Você já pediu vários links. Aguarde uma hora e tente de novo." : sendFailureMessage(result));
  }
  return done("Link enviado. Confira seu e-mail (e a caixa de spam).");
}
