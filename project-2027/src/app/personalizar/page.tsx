import { eq } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { LogoMark, Wordmark } from "@/components/shell/logo";
import { getProfile, needsOnboarding, requireUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { OnboardingWizard } from "../onboarding/wizard";

export const metadata: Metadata = { title: "Personalizar o app" };

/**
 * Passo a passo opcional (objetivos, atividade, rotina e alimentação). O cadastro não exige nada
 * disso: quem quiser sugestões mais certeiras responde aqui ou em Ajustes, quando quiser.
 */
export default async function PersonalizePage() {
  const user = await requireUser();
  if (user.kind === "responsavel") redirect("/familia");
  const profile = await getProfile(user.id);
  if (needsOnboarding(user, profile)) redirect("/onboarding");
  const [account] = await db
    .select({ birthDate: users.birthDate, termsAcceptedAt: users.termsAcceptedAt, healthConsentAt: users.healthConsentAt, guardianConsentAt: users.guardianConsentAt })
    .from(users)
    .where(eq(users.id, user.id))
    .limit(1);
  return (
    <main className="app-backdrop min-h-dvh px-5 pb-[calc(4rem+env(safe-area-inset-bottom))] pt-[calc(2rem+env(safe-area-inset-top))] sm:px-8">
      <div className="mx-auto max-w-xl">
        <div className="mb-10 flex items-center gap-3">
          <LogoMark className="size-10" />
          <Wordmark className="text-[22px]" />
          <Link href="/hoje" className="ml-auto rounded-xl px-3 py-2 text-sm font-semibold text-muted hover:text-fg">
            Agora não
          </Link>
        </div>
        <OnboardingWizard
          account={{
            name: user.name,
            birthDate: account?.birthDate ?? null,
            needsConsents: !account?.termsAcceptedAt || !account?.healthConsentAt,
            guardianConsented: Boolean(account?.guardianConsentAt),
          }}
          // Conta anterior ao cadastro público: o formulário já vem com a rotina e as preferências salvas.
          defaults={
            profile?.onboardedAt
              ? {
                  goals: profile.goals,
                  experienceLevel: profile.experienceLevel,
                  trainingPlace: profile.trainingPlace,
                  activities: profile.activities,
                  limitations: profile.limitations?.open(user.id) ?? "",
                  gymDays: profile.gymDays.map(String),
                  gymTime: profile.gymTime,
                  gymDurationMin: profile.gymDurationMin,
                  wakeTime: profile.wakeTime,
                  sleepTime: profile.sleepTime,
                  dietaryPattern: profile.dietaryPattern,
                  allergies: profile.allergies,
                  dislikes: profile.dislikes.join(", "),
                  likes: profile.likes.join(", "),
                  hydrationGoalMl: profile.hydrationGoalMl,
                }
              : undefined
          }
        />
      </div>
    </main>
  );
}
