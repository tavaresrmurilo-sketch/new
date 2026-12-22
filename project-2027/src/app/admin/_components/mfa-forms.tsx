"use client";

import { useState } from "react";
import { ActionForm, SubmitButton, type FormResult } from "@/components/ui/action-form";
import { Field, Input } from "@/components/ui/field";
import { confirmMfaSetupAction, regenerateRecoveryCodesAction, resetMfaAction, verifyMfaAction } from "../mfa-actions";

function codesFrom(result: FormResult): string[] {
  const data = result.ok ? (result.data as { recoveryCodes?: string[] } | undefined) : undefined;
  return data?.recoveryCodes ?? [];
}

/** Códigos de recuperação mostrados uma única vez, com botão para copiar. */
function RecoveryCodes({ codes }: { codes: string[] }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="space-y-3 rounded-2xl border border-accent-line bg-accent-soft p-4" role="status">
      <p className="text-sm font-semibold text-fg">Guarde estes códigos de recuperação em lugar seguro (gerenciador de senhas ou papel).</p>
      <p className="text-[13px] text-muted">Cada um vale uma vez, se você perder o celular. Eles não aparecem de novo.</p>
      <ol className="grid grid-cols-2 gap-2 font-mono text-[15px] text-fg" aria-label="Códigos de recuperação">
        {codes.map((code) => (
          <li key={code} className="rounded-lg bg-surface px-2 py-1 text-center">
            {code}
          </li>
        ))}
      </ol>
      <button
        type="button"
        className="text-sm font-semibold text-accent-bright underline underline-offset-2"
        onClick={() => {
          void navigator.clipboard?.writeText(codes.join("\n")).then(() => setCopied(true));
        }}
      >
        {copied ? "Copiados" : "Copiar códigos"}
      </button>
    </div>
  );
}

function CodeField({ id, label, hint }: { id: string; label: string; hint?: string }) {
  return (
    <Field label={label} htmlFor={id} hint={hint}>
      <Input id={id} name="code" inputMode="text" autoComplete="one-time-code" autoCapitalize="characters" spellCheck={false} required maxLength={14} placeholder="000000" />
    </Field>
  );
}

export function MfaSetupForm() {
  const [codes, setCodes] = useState<string[]>([]);
  if (codes.length > 0) {
    return (
      <div className="space-y-4">
        <RecoveryCodes codes={codes} />
        {/* Carrega a página de novo, em vez de usar <Link>: o roteador guarda por 30 s que "/admin"
            levava à configuração. Limpar esse cache na própria ação refaria esta tela e sumiria com os códigos. */}
        <button
          type="button"
          // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- recarga completa de propósito (ver acima)
          onClick={() => window.location.assign("/admin")}
          className="inline-flex min-h-11 w-full items-center justify-center rounded-2xl bg-accent px-4 font-semibold text-bg"
        >
          Guardei os códigos: ir para o painel
        </button>
      </div>
    );
  }
  return (
    <ActionForm action={confirmMfaSetupAction} onSuccess={(r) => setCodes(codesFrom(r))} keepOpen className="space-y-4">
      <CodeField id="mfa-code" label="Código de 6 dígitos do aplicativo" />
      <SubmitButton size="lg" className="w-full">
        Ativar verificação em duas etapas
      </SubmitButton>
    </ActionForm>
  );
}

export function MfaVerifyForm({ next }: { next: string }) {
  return (
    <ActionForm action={verifyMfaAction} keepOpen className="space-y-4">
      <input type="hidden" name="next" value={next} />
      <CodeField id="mfa-code" label="Código" hint="Os 6 dígitos do aplicativo autenticador ou um código de recuperação." />
      <SubmitButton size="lg" className="w-full">
        Verificar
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

export function ResetMfaForm() {
  return (
    <ActionForm action={resetMfaAction} keepOpen className="space-y-3" confirmMessage="Desativar no aparelho atual e configurar de novo?">
      <CodeField id="mfa-reset-code" label="Código atual do aplicativo" hint="Para trocar de celular: confirme com um código e leia o novo QR code em seguida." />
      <SubmitButton variant="secondary">Configurar em outro aparelho</SubmitButton>
    </ActionForm>
  );
}
