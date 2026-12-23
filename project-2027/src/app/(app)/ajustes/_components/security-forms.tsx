"use client";

import { Eye, EyeOff } from "lucide-react";
import { useState, type ReactNode } from "react";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { ActionButton } from "@/components/ui/confirm-button";
import { Field, Input } from "@/components/ui/field";
import { changePassword, deleteAccount, sendConfirmationCode } from "../actions";

/** Senha, código de confirmação e exclusão da conta: os mesmos em Ajustes e no painel da família. */

function PasswordInput({ id, name, label, autoComplete }: { id: string; name: string; label: string; autoComplete: string }) {
  const [visible, setVisible] = useState(false);
  return (
    <Field label={label} htmlFor={id}>
      <div className="relative">
        <Input id={id} name={name} type={visible ? "text" : "password"} required maxLength={128} autoComplete={autoComplete} className="pr-12" />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          className="absolute inset-y-0 right-0 flex w-12 items-center justify-center text-dim hover:text-fg"
          aria-label={visible ? "Ocultar senha" : "Mostrar senha"}
        >
          {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
        </button>
      </div>
    </Field>
  );
}

/** Conta sem senha e login antigo: o código enviado ao e-mail mostra que é a própria pessoa. */
function IdentityCodeField({ id }: { id: string }) {
  return (
    <Field label="Código de confirmação" htmlFor={id} hint="Faz um tempo que você entrou neste aparelho: enviamos um código ao seu e-mail para confirmar que é você.">
      <div className="flex gap-2">
        <Input id={id} name="identityCode" inputMode="numeric" autoComplete="one-time-code" maxLength={7} required placeholder="000000" className="min-w-0 flex-1" />
        <ActionButton action={sendConfirmationCode} size="md" className="shrink-0">
          Enviar código
        </ActionButton>
      </div>
    </Field>
  );
}

/** Prova de identidade dentro de outro formulário: a senha da conta ou, sem senha e com login antigo, o código do e-mail. */
export function IdentityFields({ idPrefix, passwordSet, needsCode }: { idPrefix: string; passwordSet: boolean; needsCode: boolean }) {
  if (passwordSet) return <PasswordInput id={`${idPrefix}-password`} name="password" label="Sua senha" autoComplete="current-password" />;
  return needsCode ? <IdentityCodeField id={`${idPrefix}-code`} /> : null;
}

export function PasswordForm({ passwordSet = true, needsCode = false }: { passwordSet?: boolean; needsCode?: boolean }) {
  return (
    <ActionForm action={changePassword} resetOnSuccess className="space-y-4">
      {passwordSet ? (
        <PasswordInput id="pw-current" name="current" label="Senha atual" autoComplete="current-password" />
      ) : (
        <p className="text-sm leading-relaxed text-muted">Sua conta não tem senha: você entra com o código por e-mail ou com o Google. Se preferir, crie uma para também entrar com e-mail e senha.</p>
      )}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <PasswordInput id="pw-next" name="next" label="Nova senha" autoComplete="new-password" />
        <PasswordInput id="pw-confirm" name="confirm" label="Confirmar nova senha" autoComplete="new-password" />
      </div>
      {needsCode && <IdentityCodeField id="pw-code" />}
      <p className="text-xs text-dim">Mínimo de 8 caracteres, com letras e números. Os outros aparelhos serão desconectados.</p>
      <SubmitButton>{passwordSet ? "Alterar senha" : "Criar senha"}</SubmitButton>
    </ActionForm>
  );
}

export function DeleteAccountForm({
  passwordSet = true,
  needsCode = false,
  confirmMessage = "Excluir a conta e todos os dados? Isso não pode ser desfeito.",
  children,
}: {
  passwordSet?: boolean;
  needsCode?: boolean;
  confirmMessage?: string;
  children?: ReactNode;
}) {
  return (
    <ActionForm action={deleteAccount} className="space-y-4" confirmMessage={confirmMessage}>
      <p className="text-sm leading-relaxed text-muted">
        {children ??
          "Apaga permanentemente perfil, treinos, refeições, hidratação, sono, hábitos, agenda e conversas com o assistente. Baixe uma cópia dos seus dados antes, se quiser guardar."}
      </p>
      <Field label="Digite EXCLUIR para confirmar" htmlFor="del-confirm">
        <Input id="del-confirm" name="confirmation" required autoComplete="off" autoCapitalize="characters" />
      </Field>
      {!passwordSet && (
        <Field label="Digite o e-mail da conta" htmlFor="del-email">
          <Input id="del-email" name="email" type="email" inputMode="email" required autoComplete="off" />
        </Field>
      )}
      <IdentityFields idPrefix="del" passwordSet={passwordSet} needsCode={needsCode} />
      <SubmitButton variant="danger" className="w-full">
        Excluir minha conta
      </SubmitButton>
    </ActionForm>
  );
}
