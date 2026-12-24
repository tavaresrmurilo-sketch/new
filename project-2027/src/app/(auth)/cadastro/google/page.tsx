import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { GOOGLE_SIGNUP_COOKIE, openPendingSignup } from "@/lib/auth/google-login";
import { registrationState } from "@/lib/auth/registration";
import { getSession } from "@/lib/auth/session";
import { REFERRAL_COOKIE } from "@/lib/referrals";
import { normalizeReferralCode } from "@/lib/referral-rules";
import { CompleteSignupForm } from "../../acesso-forms";

export const metadata: Metadata = { title: "Concluir cadastro", robots: { index: false } };

export default async function GoogleSignupPage() {
  if (await getSession()) redirect("/hoje");
  const jar = await cookies();
  const identity = openPendingSignup(jar.get(GOOGLE_SIGNUP_COOKIE)?.value);
  const state = registrationState();
  return (
    <div>
      {identity && state !== "closed" && <p className="label-caps mb-2">Último passo</p>}
      <h1 className="num text-[40px] font-bold uppercase leading-none tracking-tight">Quase lá</h1>
      {!identity ? (
        <div className="mt-6 space-y-4">
          <p className="rounded-2xl border border-line bg-surface px-4 py-3 text-sm text-muted" role="status">
            O tempo para concluir o cadastro acabou. Comece de novo.
          </p>
          <Link href="/cadastro" className="font-semibold text-accent-bright underline decoration-accent-bright/40 underline-offset-2 hover:decoration-accent-bright">
            Voltar ao cadastro
          </Link>
        </div>
      ) : state === "closed" ? (
        <p className="mt-6 rounded-2xl border border-line bg-surface px-4 py-3 text-sm text-muted">Novos cadastros estão temporariamente fechados.</p>
      ) : (
        <>
          <p className="mt-3 text-base leading-relaxed text-muted">Falta pouco para criar sua conta com o Google: só a sua data de nascimento e os aceites.</p>
          <div className="mt-8">
            <CompleteSignupForm via="google" email={identity.email} needsCode={state === "code"} referralCode={normalizeReferralCode(jar.get(REFERRAL_COOKIE)?.value)} />
          </div>
        </>
      )}
    </div>
  );
}
