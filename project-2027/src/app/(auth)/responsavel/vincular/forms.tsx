"use client";

import { Eye, EyeOff } from "lucide-react";
import { useState } from "react";
import { BirthDateField } from "@/components/features/birth-date-field";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Checkbox, Field, Input } from "@/components/ui/field";
import Link from "@/components/ui/link";
import { ADULT_AGE } from "@/lib/profile-options";
import { acceptFamilyInviteAction, createGuardianAccountAction } from "./actions";

function PasswordInput() {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <Input id="password" name="password" type={visible ? "text" : "password"} autoComplete="new-password" required className="pr-12" />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        className="absolute inset-y-0 right-0 flex w-12 items-center justify-center text-muted hover:text-fg"
        aria-label={visible ? "Esconder a senha" : "Mostrar a senha"}
      >
        {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
    </div>
  );
}

const linkClass = "font-semibold text-accent-bright underline-offset-2 hover:underline";

/** Conta de responsável: o e-mail é o do convite (já comprovado pelo link). */
export function GuardianSignupForm({ token, email }: { token: string; email: string }) {
  return (
    <ActionForm action={createGuardianAccountAction} className="space-y-4">
      <input type="hidden" name="token" value={token} />
      <Field label="E-mail" htmlFor="email" hint="O do convite. Ele não pode ser trocado aqui.">
        <Input id="email" type="email" value={email} readOnly aria-readonly="true" />
      </Field>
      <Field label="Seu nome" htmlFor="name">
        <Input id="name" name="name" autoComplete="name" required maxLength={60} />
      </Field>
      <BirthDateField
        label="Sua data de nascimento"
        hint={`O painel da família é para maiores de ${ADULT_AGE} anos.`}
        minAge={ADULT_AGE}
        tooYoung={`O painel da família é para maiores de ${ADULT_AGE} anos.`}
      />
      <Field label="Crie uma senha" htmlFor="password" hint="Mínimo de 8 caracteres, com letras e números.">
        <PasswordInput />
      </Field>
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
      <SubmitButton size="lg" className="w-full">
        Criar acesso e abrir o painel
      </SubmitButton>
    </ActionForm>
  );
}

export function AcceptInviteForm({ token }: { token: string }) {
  return (
    <ActionForm action={acceptFamilyInviteAction} className="space-y-3">
      <input type="hidden" name="token" value={token} />
      <SubmitButton size="lg" className="w-full">
        Vincular e abrir o painel
      </SubmitButton>
    </ActionForm>
  );
}
