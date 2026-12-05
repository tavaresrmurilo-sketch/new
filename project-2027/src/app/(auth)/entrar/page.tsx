import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth/session";
import { registrationState } from "@/lib/auth/registration";
import { LoginForm } from "../auth-forms";

export const metadata: Metadata = { title: "Entrar" };

export default async function LoginPage({ searchParams }: PageProps<"/entrar">) {
  if (await getSession()) redirect("/hoje");
  const params = await searchParams;
  const next = typeof params.next === "string" ? params.next : undefined;
  const deleted = params.conta === "excluida";
  const registration = await registrationState();
  if (registration === "first") redirect(deleted ? "/cadastro?conta=excluida" : "/cadastro");
  return (
    <div>
      {deleted && <p className="mb-6 rounded-2xl border border-line bg-surface px-4 py-3 text-sm text-muted">Conta excluída. Todos os dados foram apagados.</p>}
      <h1 className="num text-[40px] font-bold uppercase leading-none tracking-tight">Bem-vindo de volta</h1>
      <p className="mt-3 text-[15px] text-muted">Entre para ver o seu dia, o treino e a sua evolução.</p>
      <div className="mt-8">
        <LoginForm next={next} />
      </div>
      {registration === "code" && (
        <p className="mt-8 text-center text-sm text-muted">
          Tem um convite?{" "}
          <Link href="/cadastro" className="font-semibold text-accent-bright hover:underline">
            Criar conta
          </Link>
        </p>
      )}
    </div>
  );
}
