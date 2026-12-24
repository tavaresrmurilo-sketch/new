import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { registrationState } from "@/lib/auth/registration";
import { getSession } from "@/lib/auth/session";
import { EMAIL_SIGNUP_COOKIE, openEmailSignup } from "@/lib/auth/signup";
import { REFERRAL_COOKIE } from "@/lib/referrals";
import { normalizeReferralCode } from "@/lib/referral-rules";
import { CompleteSignupForm } from "../../acesso-forms";

export const metadata: Metadata = { title: "Concluir cadastro", robots: { index: false } };

/** Depois do código: data de nascimento, peso e altura opcionais e os aceites. */
export default async function CompleteSignupPage() {
  if (await getSession()) redirect("/hoje");
  const jar = await cookies();
  const pending = openEmailSignup(jar.get(EMAIL_SIGNUP_COOKIE)?.value);
  const state = registrationState();
  const referral = pending?.referralCode ?? normalizeReferralCode(jar.get(REFERRAL_COOKIE)?.value);
  return (
    <div>
      {pending && state !== "closed" && <p className="label-caps mb-2">Passo 3 de 3</p>}
      <h1 className="num text-[40px] font-bold uppercase leading-none tracking-tight">Quase lá</h1>
      {!pending ? (
        <div className="mt-6 space-y-4">
          <p className="rounded-2xl border border-line bg-surface px-4 py-3 text-sm text-muted" role="status">
            O tempo para concluir o cadastro acabou. Peça um novo código.
          </p>
          <Link href="/cadastro" className="font-semibold text-accent-bright underline decoration-accent-bright/40 underline-offset-2 hover:decoration-accent-bright">
            Voltar ao cadastro
          </Link>
        </div>
      ) : state === "closed" ? (
        <p className="mt-6 rounded-2xl border border-line bg-surface px-4 py-3 text-sm text-muted">Novos cadastros estão temporariamente fechados.</p>
      ) : (
        <>
          <p className="mt-3 text-base leading-relaxed text-muted">E-mail confirmado. Agora só a sua data de nascimento e os aceites.</p>
          <div className="mt-8">
            <CompleteSignupForm via="codigo" email={pending.email} needsCode={state === "code"} referralCode={referral} />
          </div>
        </>
      )}
    </div>
  );
}
