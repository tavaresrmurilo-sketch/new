"use client";

import { Eye, EyeOff } from "lucide-react";
import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Checkbox, Field, Input } from "@/components/ui/field";
import { ADULT_AGE, ageOn, MIN_AGE } from "@/lib/profile-options";
import { loginAction, registerAction } from "./actions";

const noSubscribe = () => () => {};
const deviceTimezone = () => Intl.DateTimeFormat().resolvedOptions().timeZone ?? "";
const deviceToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

function PasswordInput({ autoComplete, id }: { autoComplete: string; id: string }) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <Input id={id} name="password" type={visible ? "text" : "password"} autoComplete={autoComplete} required className="pr-12" />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        className="absolute right-1 top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-xl text-dim hover:text-fg"
        aria-label={visible ? "Ocultar senha" : "Mostrar senha"}
      >
        {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
    </div>
  );
}

export function LoginForm({ next }: { next?: string }) {
  return (
    <ActionForm action={loginAction} className="space-y-4">
      {next && <input type="hidden" name="next" value={next} />}
      <Field label="E-mail" htmlFor="email">
        <Input id="email" name="email" type="email" autoComplete="email" inputMode="email" required />
      </Field>
      <Field label="Senha" htmlFor="password">
        <PasswordInput id="password" autoComplete="current-password" />
      </Field>
      <SubmitButton size="lg" className="mt-2 w-full">
        Entrar
      </SubmitButton>
    </ActionForm>
  );
}

const linkClass = "font-semibold text-accent-bright underline-offset-2 hover:underline";

export function RegisterForm({ needsCode, formToken }: { needsCode: boolean; formToken: string }) {
  const timezone = useSyncExternalStore(noSubscribe, deviceTimezone, () => "");
  const today = useSyncExternalStore(noSubscribe, deviceToday, () => "");
  const [birthDate, setBirthDate] = useState("");
  const age = today ? ageOn(birthDate, today) : null;
  const minor = age !== null && age >= MIN_AGE && age < ADULT_AGE;
  const tooYoung = age !== null && age < MIN_AGE;

  return (
    <ActionForm action={registerAction} className="space-y-4">
      <input type="hidden" name="formToken" value={formToken} />
      <input type="hidden" name="timezone" value={timezone} />
      {/* Campo-isca: invisível para pessoas; robôs costumam preenchê-lo. */}
      <div aria-hidden className="absolute -left-[9999px] top-auto h-px w-px overflow-hidden">
        <label htmlFor="website">Site</label>
        <input id="website" name="website" type="text" tabIndex={-1} autoComplete="off" defaultValue="" />
      </div>
      <Field label="Seu nome" htmlFor="name">
        <Input id="name" name="name" autoComplete="given-name" required minLength={2} maxLength={60} />
      </Field>
      <Field label="E-mail" htmlFor="email">
        <Input id="email" name="email" type="email" autoComplete="email" inputMode="email" required />
      </Field>
      <Field label="Senha" htmlFor="password" hint="Mínimo de 8 caracteres, com letras e números.">
        <PasswordInput id="password" autoComplete="new-password" />
      </Field>
      <Field
        label="Data de nascimento"
        htmlFor="birthDate"
        hint={tooYoung ? `O PROJECT 2027 é para pessoas a partir de ${MIN_AGE} anos.` : "Usada para adaptar as recomendações à sua idade."}
      >
        <Input
          id="birthDate"
          name="birthDate"
          type="date"
          required
          min="1900-01-01"
          max={today || undefined}
          autoComplete="bday"
          value={birthDate}
          onChange={(e) => setBirthDate(e.target.value)}
        />
      </Field>
      {needsCode && (
        <Field label="Código de convite" htmlFor="code" hint="O cadastro está protegido por convite no momento.">
          <Input id="code" name="code" required autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
        </Field>
      )}
      <div className="space-y-1 rounded-2xl border border-line bg-surface px-4 py-3">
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
        {minor && (
          <Checkbox
            id="guardianConsent"
            name="guardianConsent"
            required
            label="Tenho menos de 18 anos e meu pai, mãe ou responsável legal está ciente e de acordo com o uso do app."
          />
        )}
      </div>
      <SubmitButton size="lg" className="mt-2 w-full">
        Criar conta grátis
      </SubmitButton>
    </ActionForm>
  );
}
