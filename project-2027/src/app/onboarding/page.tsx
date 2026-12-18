import { eq } from "drizzle-orm";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LogoMark, Wordmark } from "@/components/shell/logo";
import { getProfile, needsOnboarding, requireUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { QuickSetupForm } from "./quick-setup-form";

export const metadata: Metadata = { title: "Configuração inicial" };

/**
 * Conta sem os dados mínimos (contas antigas ou criadas por link): só data de nascimento, aceites
 * e, se quiser, peso e altura. Objetivos, rotina e alimentação ficam para Ajustes ou o passo a
 * passo opcional em /personalizar.
 */
export default async function OnboardingPage() {
  const user = await requireUser();
  if (user.kind === "responsavel") redirect("/familia");
  const profile = await getProfile(user.id);
  if (!needsOnboarding(user, profile)) redirect("/hoje");
  const [account] = await db
    .select({ birthDate: users.birthDate, termsAcceptedAt: users.termsAcceptedAt, healthConsentAt: users.healthConsentAt, guardianConsentAt: users.guardianConsentAt })
    .from(users)
    .where(eq(users.id, user.id))
    .limit(1);
  return (
    <main className="app-backdrop min-h-dvh px-5 pb-[calc(4rem+env(safe-area-inset-bottom))] pt-[calc(2rem+env(safe-area-inset-top))] sm:px-8">
      <div className="mx-auto max-w-md">
        <div className="mb-10 flex items-center gap-3">
          <LogoMark className="size-10" />
          <Wordmark className="text-[22px]" />
        </div>
        <h1 className="num text-[40px] font-bold uppercase leading-none tracking-tight">Falta pouco</h1>
        <p className="mt-3 text-base leading-relaxed text-muted">Só o essencial para começar. O resto você ajusta depois, quando quiser.</p>
        <div className="mt-8">
          <QuickSetupForm
            birthDate={account?.birthDate ?? null}
            needsConsents={!account?.termsAcceptedAt || !account?.healthConsentAt}
            guardianConsented={Boolean(account?.guardianConsentAt)}
          />
        </div>
      </div>
    </main>
  );
}
