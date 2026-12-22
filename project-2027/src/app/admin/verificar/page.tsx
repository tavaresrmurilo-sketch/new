import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { LogoMark, Wordmark } from "@/components/shell/logo";
import { requireAdmin } from "@/lib/admin/auth";
import { adminMfaGate } from "@/lib/admin/mfa";
import { MfaVerifyForm } from "../_components/mfa-forms";

export const metadata: Metadata = { title: "Verificação em duas etapas", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/** Pede o código do aplicativo autenticador antes de abrir o painel administrativo. */
export default async function AdminVerifyPage({ searchParams }: PageProps<"/admin/verificar">) {
  const admin = await requireAdmin({ mfa: "pendente" });
  const sp = await searchParams;
  const raw = typeof sp.next === "string" ? sp.next : "/admin";
  const next = /^\/admin(\/[\w-]+)*$/.test(raw) && !raw.startsWith("/admin/verificar") ? raw : "/admin";
  const gate = await adminMfaGate(admin.id, admin.sessionId);
  if (gate === "configurar") redirect("/admin/seguranca");
  if (gate === "ok") redirect(next);
  return (
    <main className="app-backdrop flex min-h-dvh items-center justify-center px-5 py-10">
      <div className="w-full max-w-md space-y-5">
        <div className="flex items-center gap-3">
          <LogoMark id="logo-2fa-verificar" className="size-10" />
          <Wordmark className="text-[22px]" />
        </div>
        <h1 className="num text-[30px] font-bold uppercase leading-none tracking-tight">Verificação em duas etapas</h1>
        <p className="text-base leading-relaxed text-muted">Para abrir o painel administrativo, digite o código que aparece agora no seu aplicativo autenticador.</p>
        <MfaVerifyForm next={next} />
        <p className="text-[13px] leading-relaxed text-dim">Perdeu o celular? Use um dos códigos de recuperação guardados quando você ativou a verificação.</p>
        <Link href="/hoje" className="block text-center text-sm font-semibold text-accent-bright underline underline-offset-2">
          Voltar ao app
        </Link>
      </div>
    </main>
  );
}
