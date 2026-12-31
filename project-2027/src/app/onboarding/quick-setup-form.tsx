"use client";

import { useState, useSyncExternalStore } from "react";
import { BirthDateField } from "@/components/features/birth-date-field";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Checkbox, Field, Input } from "@/components/ui/field";
import Link from "@/components/ui/link";
import { APP_NAME } from "@/lib/brand";
import { ADULT_AGE, ageOn, MIN_AGE } from "@/lib/profile-options";
import { completeQuickSetup } from "./actions";

const noSubscribe = () => () => {};
const deviceTimezone = () => Intl.DateTimeFormat().resolvedOptions().timeZone ?? "";
const deviceToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const linkClass = "font-semibold text-accent-bright underline-offset-2 hover:underline";

export function QuickSetupForm({ birthDate: saved, needsConsents, guardianConsented }: { birthDate: string | null; needsConsents: boolean; guardianConsented: boolean }) {
  const timezone = useSyncExternalStore(noSubscribe, deviceTimezone, () => "");
  const today = useSyncExternalStore(noSubscribe, deviceToday, () => "");
  const [birthDate, setBirthDate] = useState(saved ?? "");
  const age = today ? ageOn(birthDate, today) : null;
  const minor = age !== null && age < ADULT_AGE;
  return (
    <ActionForm action={completeQuickSetup} className="space-y-5">
      <input type="hidden" name="timezone" value={timezone} />
      {!saved && (
        <BirthDateField hint="Para adaptar as recomendações à sua idade." minAge={MIN_AGE} tooYoung={`O ${APP_NAME} é para pessoas a partir de ${MIN_AGE} anos.`} onChange={setBirthDate} />
      )}
      <div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Peso (kg) · opcional" htmlFor="weightKg">
            <Input id="weightKg" name="weightKg" inputMode="decimal" autoComplete="off" placeholder="Ex.: 70" maxLength={6} />
          </Field>
          <Field label="Altura (cm) · opcional" htmlFor="heightCm">
            <Input id="heightCm" name="heightCm" inputMode="numeric" autoComplete="off" placeholder="Ex.: 170" maxLength={3} />
          </Field>
        </div>
        <p className="mt-1.5 text-xs leading-relaxed text-dim">
          {minor ? "Ficam só para você. Para menores de 18 anos, o app não usa peso em metas nem comparações." : "Pode deixar em branco e mudar depois em Ajustes."}
        </p>
      </div>
      {(needsConsents || (minor && !guardianConsented)) && (
        <div className="space-y-1 rounded-2xl border border-line bg-surface px-4 py-3">
          {needsConsents && (
            <>
              <Checkbox
                id="acceptTerms"
                name="acceptTerms"
                required
                label={
                  <>
                    Li e aceito os{" "}
                    <Link href="/termos" target="_blank" className={linkClass}>
                      Termos de Uso
                    </Link>{" "}
                    e a{" "}
                    <Link href="/privacidade" target="_blank" className={linkClass}>
                      Política de Privacidade
                    </Link>
                    .
                  </>
                }
              />
              <Checkbox
                id="healthConsent"
                name="healthConsent"
                required
                label="Autorizo o uso dos meus dados de saúde (alimentação, treinos, sono, hidratação e bem-estar) só para personalizar o app. Posso exportar ou apagar tudo quando quiser."
              />
            </>
          )}
          {minor && !guardianConsented && (
            <Checkbox id="guardianConsent" name="guardianConsent" required label="Meu pai, mãe ou responsável legal está ciente e de acordo com o uso do app." />
          )}
        </div>
      )}
      <SubmitButton size="lg" className="w-full">
        Começar
      </SubmitButton>
      <p className="text-center text-xs leading-relaxed text-dim">
        Objetivos, treino e alimentação ficam para depois: a tela Hoje mostra por onde começar.
      </p>
    </ActionForm>
  );
}
