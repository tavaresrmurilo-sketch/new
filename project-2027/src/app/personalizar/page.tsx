import { eq, sql } from "drizzle-orm";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { BrandRow } from "@/components/shell/brand-row";
import { getProfile, needsOnboarding, requireUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { habits, users, workoutPlans } from "@/lib/db/schema";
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
  const one = sql<number>`1`;
  const [plan, habit] = await Promise.all([
    db.select({ one }).from(workoutPlans).where(eq(workoutPlans.userId, user.id)).limit(1),
    db.select({ one }).from(habits).where(eq(habits.userId, user.id)).limit(1),
  ]);
  return (
    <main className="bg-bg min-h-dvh px-5 pt-[calc(22*var(--u)+env(safe-area-inset-top))] sm:px-8">
      <BrandRow className="u-px-31 -mx-5 mb-5 sm:mx-0 sm:px-0" />
      <div className="mx-auto max-w-xl">
        <OnboardingWizard
          account={{
            name: user.name,
            birthDate: account?.birthDate ?? null,
            needsConsents: !account?.termsAcceptedAt || !account?.healthConsentAt,
            guardianConsented: Boolean(account?.guardianConsentAt),
          }}
          hasPlans={plan.length > 0}
          hasHabits={habit.length > 0}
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
