"use client";

import { Eye, EyeOff } from "lucide-react";
import { useState } from "react";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Field, Input } from "@/components/ui/field";
import { loginAction, registerAction } from "./actions";

function PasswordInput({ autoComplete, id }: { autoComplete: string; id: string }) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <Input id={id} name="password" type={visible ? "text" : "password"} autoComplete={autoComplete} required className="pr-12" />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        className="absolute right-2 top-1/2 flex size-9 -translate-y-1/2 items-center justify-center rounded-xl text-dim hover:text-fg"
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

export function RegisterForm({ needsCode }: { needsCode: boolean }) {
  return (
    <ActionForm action={registerAction} className="space-y-4">
      <Field label="Seu nome" htmlFor="name">
        <Input id="name" name="name" autoComplete="given-name" required maxLength={60} />
      </Field>
      <Field label="E-mail" htmlFor="email">
        <Input id="email" name="email" type="email" autoComplete="email" inputMode="email" required />
      </Field>
      <Field label="Senha" htmlFor="password" hint="Mínimo de 8 caracteres, com letras e números.">
        <PasswordInput id="password" autoComplete="new-password" />
      </Field>
      {needsCode && (
        <Field label="Código de convite" htmlFor="code" hint="Definido pelo dono do app na variável SIGNUP_CODE.">
          <Input id="code" name="code" required autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
        </Field>
      )}
      <SubmitButton size="lg" className="mt-2 w-full">
        Criar conta
      </SubmitButton>
    </ActionForm>
  );
}
