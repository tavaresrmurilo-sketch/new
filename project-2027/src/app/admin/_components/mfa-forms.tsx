"use client";

import { useState } from "react";
import { toast } from "sonner";
import { ActionForm, SubmitButton, type FormResult } from "@/components/ui/action-form";
import { buttonClasses } from "@/components/ui/button";
import { ConfirmButton } from "@/components/ui/confirm-button";
import { Field, Input } from "@/components/ui/field";
import { copyText } from "@/lib/copy-text";
import { setUserRole } from "../actions";
import { confirmMfaSetupAction, confirmWithCodeAction, regenerateRecoveryCodesAction, renamePasskeyAction, verifyMfaAction, verifyServerTokenAction } from "../mfa-actions";

function codesFrom(result: FormResult): string[] {
  const data = result.ok ? (result.data as { recoveryCodes?: string[] } | undefined) : undefined;
  return data?.recoveryCodes ?? [];
}

function CopyButton({ text, children }: { text: string; children: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="text-sm font-semibold text-go underline decoration-leaf/50 underline-offset-2 hover:decoration-leaf"
      onClick={() => {
        void copyText(text).then((ok) => (ok ? setCopied(true) : toast.info("Selecione o texto e copie.")));
      }}
    >
      {copied ? "Copiado" : children}
    </button>
  );
}

/** Códigos de recuperação mostrados uma única vez, com botão para copiar. */
export function RecoveryCodes({ codes }: { codes: string[] }) {
  return (
    <div className="space-y-3 rounded-2xl border border-accent-line bg-accent-soft p-4" role="status">
      <p className="text-sm font-semibold text-fg">Guarde estes códigos de recuperação em lugar seguro (gerenciador de senhas ou papel).</p>
      <p className="text-[13px] text-muted">Cada um vale uma vez, se você perder os aparelhos. Eles não aparecem de novo, e os anteriores deixaram de valer. Evite tirar foto da tela.</p>
      <ol className="grid grid-cols-2 gap-2 font-mono text-[15px] text-fg" aria-label="Códigos de recuperação">
        {codes.map((code) => (
          <li key={code} className="rounded-lg bg-surface px-2 py-1 text-center">
            {code}
          </li>
        ))}
      </ol>
      <CopyButton text={codes.join("\n")}>Copiar códigos</CopyButton>
    </div>
  );
}

/**
 * Carrega a página de novo, em vez de usar <Link>: o roteador guarda por 30 s que "/admin" levava à
 * configuração. Limpar esse cache na própria ação refaria a tela e sumiria com os códigos.
 */
export function GoToPanel({ children = "Guardei os códigos: ir para o painel" }: { children?: string }) {
  return (
    <button
      type="button"
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- recarga completa de propósito (ver acima)
      onClick={() => window.location.assign("/admin")}
      className={buttonClasses("primary", "lg", "w-full")}
    >
      {children}
    </button>
  );
}

function CodeField({ id, label, hint, placeholder = "000000" }: { id: string; label: string; hint?: string; placeholder?: string }) {
  return (
    <Field label={label} htmlFor={id} hint={hint}>
      <Input id={id} name="code" inputMode="text" autoComplete="one-time-code" autoCapitalize="characters" spellCheck={false} required maxLength={14} placeholder={placeholder} />
    </Field>
  );
}

/** Confirma a chave nova do aplicativo autenticador com o primeiro código. */
export function MfaSetupForm() {
  const [result, setResult] = useState<FormResult | null>(null);
  if (result?.ok) {
    const codes = codesFrom(result);
    return (
      <div className="space-y-4">
        {codes.length > 0 ? (
          <RecoveryCodes codes={codes} />
        ) : (
          <p className="rounded-2xl border border-accent-line bg-accent-soft px-4 py-3 text-sm text-fg" role="status">
            {result.message} Os seus códigos de recuperação continuam os mesmos.
          </p>
        )}
        <GoToPanel>{codes.length > 0 ? "Guardei os códigos: ir para o painel" : "Ir para o painel"}</GoToPanel>
      </div>
    );
  }
  return (
    <ActionForm action={confirmMfaSetupAction} onSuccess={setResult} keepOpen inlineErrors className="space-y-4">
      <CodeField id="mfa-code" label="Código de 6 dígitos do aplicativo" />
      <SubmitButton size="lg" className="w-full">
        Ativar esta chave
      </SubmitButton>
    </ActionForm>
  );
}

/**
 * `app`: há um aplicativo autenticador ativo. Sem ele, a tela só fala nos códigos que de fato
 * funcionam. Com `onVerified`, confirma sem sair da tela em uso.
 */
export function MfaVerifyForm({ next = "/admin", primary, app, onVerified }: { next?: string; primary: boolean; app: boolean; onVerified?: () => void }) {
  return (
    <ActionForm action={onVerified ? confirmWithCodeAction : verifyMfaAction} onSuccess={onVerified && (() => onVerified())} keepOpen inlineErrors className="space-y-4">
      <input type="hidden" name="next" value={next} />
      {app ? (
        <CodeField id="mfa-code" label="Código" hint="Os 6 dígitos do aplicativo autenticador, um código de recuperação ou o código de ativação que você recebeu." />
      ) : (
        <CodeField id="mfa-code" label="Código" placeholder="XXXXX-XXXXX" hint="Um código de recuperação ou o código de ativação que você recebeu." />
      )}
      <SubmitButton size="lg" variant={primary ? "primary" : "secondary"} className="w-full">
        Verificar código
      </SubmitButton>
    </ActionForm>
  );
}

/** Último recurso: prova de controle do servidor (primeira configuração ou perda de tudo). */
export function ServerTokenForm({ next, primary }: { next: string; primary: boolean }) {
  return (
    <ActionForm action={verifyServerTokenAction} keepOpen inlineErrors className="space-y-4">
      <input type="hidden" name="next" value={next} />
      <Field label="Token do servidor" htmlFor="server-token" hint="O valor de ADMIN_SETUP_TOKEN, em Vercel › Settings › Environment Variables.">
        <Input id="server-token" name="token" type="password" autoComplete="off" spellCheck={false} required maxLength={300} />
      </Field>
      <SubmitButton size="lg" variant={primary ? "primary" : "secondary"} className="w-full">
        Confirmar com o token
      </SubmitButton>
    </ActionForm>
  );
}

export function RegenerateRecoveryCodesForm() {
  const [codes, setCodes] = useState<string[]>([]);
  return (
    <div className="space-y-3">
      {codes.length > 0 && <RecoveryCodes codes={codes} />}
      <ActionForm action={regenerateRecoveryCodesAction} onSuccess={(r) => setCodes(codesFrom(r))} keepOpen confirmMessage="Gerar novos códigos? Os anteriores deixam de valer.">
        <SubmitButton variant="secondary">Gerar novos códigos de recuperação</SubmitButton>
      </ActionForm>
    </div>
  );
}

export function RenamePasskeyForm({ id, label }: { id: string; label: string }) {
  return (
    <details className="text-sm">
      <summary className="inline-flex min-h-10 cursor-pointer list-none items-center font-bold text-go underline-offset-4 hover:underline marker:content-none">Renomear</summary>
      <ActionForm action={renamePasskeyAction} keepOpen className="mt-2 flex flex-wrap items-end gap-2">
        <input type="hidden" name="id" value={id} />
        <Field label={`Novo nome para ${label}`} htmlFor={`rename-${id}`}>
          <Input id={`rename-${id}`} name="label" defaultValue={label} maxLength={40} required autoComplete="off" />
        </Field>
        <SubmitButton variant="secondary" size="sm">
          Salvar nome
        </SubmitButton>
      </ActionForm>
    </details>
  );
}

/**
 * Conceder ou retirar o papel de administrador. Os dois botões ficam no mesmo componente para o
 * código de ativação continuar na tela depois que a página se atualiza com o papel novo.
 */
export function AdminRoleControl({ id, isAdmin }: { id: string; isAdmin: boolean }) {
  const [code, setCode] = useState<string | null>(null);
  return (
    <div className="w-full space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-muted">Papel:</span>
        <ConfirmButton
          key={isAdmin ? "retirar" : "conceder"}
          size="sm"
          confirmLabel={isAdmin ? "Retirar admin?" : "Tornar admin?"}
          action={async () => {
            const result = await setUserRole(id, isAdmin ? "user" : "admin");
            if (result.ok) setCode(result.data?.activationCode ?? null);
            return result;
          }}
        >
          {isAdmin ? "Retirar administrador" : "Tornar administrador"}
        </ConfirmButton>
      </div>
      {code && (
        <div className="space-y-2 rounded-2xl border border-accent-line bg-accent-soft p-4 text-sm" role="status">
          <p className="font-semibold text-fg">Código de ativação: entregue pessoalmente ou por um canal seguro.</p>
          <p className="font-mono text-[17px] text-fg" id="activation-code">
            {code}
          </p>
          <p className="text-[13px] text-muted">Vale uma vez, por 7 dias, e não aparece de novo. A pessoa digita este código no primeiro acesso ao painel, antes de cadastrar o aparelho dela.</p>
          <CopyButton text={code}>Copiar código</CopyButton>
        </div>
      )}
    </div>
  );
}
