import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { googleLoginAvailable } from "@/lib/auth/google-login";
import { registrationState } from "@/lib/auth/registration";
import { issueFormToken } from "@/lib/auth/form-token";
import { getSession } from "@/lib/auth/session";
import { emailAvailable } from "@/lib/email/send";
import { appSecret } from "@/lib/env";
import { EmailCodeForm } from "../acesso-forms";
import { GoogleButton, LoginForm, OrDivider } from "../auth-forms";

export const metadata: Metadata = { title: "Entrar" };

const GOOGLE_MESSAGES: Record<string, string> = {
  cancelado: "Login com Google cancelado.",
  erro: "Não foi possível entrar com o Google. Tente de novo.",
  indisponivel: "O login com Google não está disponível no momento.",
  configuracao: "O login com Google está com a configuração incorreta no servidor. Entre com e-mail e senha e avise o responsável pelo app.",
  suspensa: "Esta conta está suspensa. Fale com o suporte pelo contato da Política de Privacidade.",
};

export default async function LoginPage({ searchParams }: PageProps<"/entrar">) {
  if (await getSession()) redirect("/hoje");
  const params = await searchParams;
  const next = typeof params.next === "string" ? params.next : undefined;
  const deleted = params.conta === "excluida";
  const googleMessage = typeof params.google === "string" ? GOOGLE_MESSAGES[params.google] : undefined;
  const registration = registrationState();
  const google = googleLoginAvailable();
  const codeLogin = emailAvailable();
  return (
    <div>
      {deleted && <p className="mb-6 rounded-2xl border border-line bg-surface px-4 py-3 text-sm text-muted">Conta excluída. Todos os dados foram apagados.</p>}
      {googleMessage && (
        <p className="mb-6 rounded-2xl border border-line bg-surface px-4 py-3 text-sm text-muted" role="status">
          {googleMessage}
        </p>
      )}
      <h1 className="num text-[40px] font-bold uppercase leading-none tracking-tight">Bem-vindo de volta</h1>
      <p className="mt-3 text-base text-muted">
        {codeLogin ? "Digite seu e-mail e use o código que vamos enviar. Sem senha." : "Entre para ver seu dia, seus treinos, sua alimentação e sua evolução."}
      </p>
      <div className="mt-8">
        {google && (
          <>
            <GoogleButton next={next} />
            <OrDivider />
          </>
        )}
        {codeLogin ? (
          <>
            <EmailCodeForm intent="entrar" formToken={issueFormToken(appSecret(), "signup")} next={next} />
            {/* Contas antigas que preferem a senha continuam podendo usá-la. */}
            <details className="group mt-6 rounded-2xl border border-line bg-surface">
              <summary className="flex min-h-11 cursor-pointer list-none items-center px-4 text-sm font-semibold text-muted marker:content-none hover:text-fg">Prefere entrar com a sua senha?</summary>
              <div className="border-t border-line px-4 pb-4 pt-4">
                <LoginForm next={next} idPrefix="senha-" />
              </div>
            </details>
          </>
        ) : (
          <LoginForm next={next} />
        )}
      </div>
      {registration !== "closed" && (
        <p className="mt-8 text-center text-sm text-muted">
          Ainda não tem conta?{" "}
          <Link href="/cadastro" className="font-semibold text-accent-bright underline decoration-accent-bright/40 underline-offset-2 hover:decoration-accent-bright">
            Criar conta grátis
          </Link>
        </p>
      )}
    </div>
  );
}
