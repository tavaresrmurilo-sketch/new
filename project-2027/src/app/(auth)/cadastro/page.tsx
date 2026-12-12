import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { issueFormToken } from "@/lib/auth/form-token";
import { googleLoginAvailable } from "@/lib/auth/google-login";
import { emailAvailable } from "@/lib/email/send";
import { registrationState } from "@/lib/auth/registration";
import { getSession } from "@/lib/auth/session";
import { appSecret } from "@/lib/env";
import { GoogleButton, OrDivider, RegisterForm } from "../auth-forms";

export const metadata: Metadata = { title: "Criar conta" };

export default async function RegisterPage({ searchParams }: PageProps<"/cadastro">) {
  if (await getSession()) redirect("/hoje");
  const deleted = (await searchParams).conta === "excluida";
  const state = registrationState();
  return (
    <div>
      {deleted && <p className="mb-6 rounded-2xl border border-line bg-surface px-4 py-3 text-sm text-muted">Conta excluída. Todos os dados foram apagados.</p>}
      <h1 className="num text-[40px] font-bold uppercase leading-none tracking-tight">Criar conta</h1>
      <p className="mt-3 text-base leading-relaxed text-muted">
        {state === "closed"
          ? "Novos cadastros estão temporariamente fechados. Tente novamente mais tarde."
          : "Grátis. Alimentação, treinos, hidratação, sono e hábitos organizados no seu ritmo."}
      </p>
      {state !== "closed" && (
        <div className="mt-8">
          {googleLoginAvailable() && (
            <>
              <GoogleButton label="Criar conta com Google" />
              <OrDivider />
            </>
          )}
          <RegisterForm needsCode={state === "code"} formToken={issueFormToken(appSecret(), "signup")} emailMode={emailAvailable()} />
        </div>
      )}
      <p className="mt-8 text-center text-sm text-muted">
        Já tem conta?{" "}
        <Link href="/entrar" className="font-semibold text-accent-bright underline decoration-accent-bright/40 underline-offset-2 hover:decoration-accent-bright">
          Entrar
        </Link>
      </p>
    </div>
  );
}
