import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth/session";
import { registrationState, signupNeedsCode } from "@/lib/auth/registration";
import { RegisterForm } from "../auth-forms";

export const metadata: Metadata = { title: "Criar conta" };

export default async function RegisterPage({ searchParams }: PageProps<"/cadastro">) {
  if (await getSession()) redirect("/hoje");
  const deleted = (await searchParams).conta === "excluida";
  const state = await registrationState();
  const needsCode = signupNeedsCode(state);
  return (
    <div>
      {deleted && <p className="mb-6 rounded-2xl border border-line bg-surface px-4 py-3 text-sm text-muted">Conta excluída. Todos os dados foram apagados.</p>}
      <h1 className="num text-[40px] font-bold uppercase leading-none tracking-tight">
        {state === "first" ? "Vamos começar" : "Criar conta"}
      </h1>
      <p className="mt-3 text-[15px] leading-relaxed text-muted">
        {state === "first"
          ? needsCode
            ? "Crie a conta principal do app com o código de convite definido em SIGNUP_CODE."
            : "Crie a conta principal do app. Depois disso o cadastro fica fechado (ou protegido por código de convite)."
          : state === "code"
            ? "O cadastro neste app exige um código de convite."
            : "O cadastro está fechado neste app."}
      </p>
      {state === "closed" ? (
        <p className="mt-8 rounded-2xl border border-line bg-surface p-4 text-sm leading-relaxed text-muted">
          Para liberar novas contas, defina a variável <code className="text-fg">SIGNUP_CODE</code> nas configurações do
          projeto na Vercel e compartilhe o código com quem vai usar.
        </p>
      ) : (
        <div className="mt-8">
          <RegisterForm needsCode={needsCode} />
        </div>
      )}
      {state !== "first" && (
        <p className="mt-8 text-center text-sm text-muted">
          Já tem conta?{" "}
          <Link href="/entrar" className="font-semibold text-accent-bright hover:underline">
            Entrar
          </Link>
        </p>
      )}
    </div>
  );
}
