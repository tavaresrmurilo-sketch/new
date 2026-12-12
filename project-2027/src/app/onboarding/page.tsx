import { eq } from "drizzle-orm";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LogoMark, Wordmark } from "@/components/shell/logo";
import { getProfile, requireUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { OnboardingWizard } from "./wizard";

export const metadata: Metadata = { title: "Configuração inicial" };

export default async function OnboardingPage() {
  const user = await requireUser();
  const profile = await getProfile(user.id);
  if (profile?.onboardedAt) redirect("/hoje");
  const [account] = await db
    .select({ birthDate: users.birthDate, termsAcceptedAt: users.termsAcceptedAt, healthConsentAt: users.healthConsentAt, guardianConsentAt: users.guardianConsentAt })
    .from(users)
    .where(eq(users.id, user.id))
    .limit(1);
  return (
    <div className="app-backdrop min-h-dvh px-5 pb-[calc(4rem+env(safe-area-inset-bottom))] pt-[calc(2rem+env(safe-area-inset-top))] sm:px-8">
      <div className="mx-auto max-w-xl">
        <div className="mb-10 flex items-center gap-3">
          <LogoMark className="size-10" />
          <Wordmark className="text-[22px]" />
        </div>
        <OnboardingWizard
          account={{
            name: user.name,
            birthDate: account?.birthDate ?? null,
            needsConsents: !account?.termsAcceptedAt || !account?.healthConsentAt,
            guardianConsented: Boolean(account?.guardianConsentAt),
          }}
        />
      </div>
    </div>
  );
}
