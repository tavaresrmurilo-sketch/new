"use client";

import { browserSupportsWebAuthn, sendSignal, startAuthentication, startRegistration } from "@simplewebauthn/browser";
import { Fingerprint } from "lucide-react";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { buttonClasses } from "@/components/ui/button";
import { ConfirmButton } from "@/components/ui/confirm-button";
import { Field, Input } from "@/components/ui/field";
import { Spinner } from "@/components/ui/spinner";
import type { ActionResult } from "@/lib/actions";
import { ceremonyError, PASSKEY_LABEL_MAX, suggestedLabel } from "@/lib/admin/passkey-labels";
import { isOutdated, OUTDATED_SENTENCE } from "@/lib/client/notices";
import { passkeyLoginAction, passkeyLoginOptionsAction, passkeyRegisterAction, passkeyRegisterOptionsAction, revokePasskeyAction } from "../mfa-actions";
import { GoToPanel, RecoveryCodes } from "./mfa-forms";

const noSubscribe = () => () => {};
/** No servidor (e no primeiro desenho) supõe que há suporte, para a tela não piscar. */
const usePasskeySupport = () => useSyncExternalStore(noSubscribe, browserSupportsWebAuthn, () => true);

/** O desafio vale 5 minutos no servidor; depois de 4, pede outro antes de usar. */
const FRESH_MS = 4 * 60_000;

const OFFLINE = "Não foi possível falar com o servidor. Confira a conexão e tente de novo.";
/** Sessão encerrada ou verificação vencida: o roteador já está levando à tela certa, então não é um erro para mostrar. */
const isRedirect = (error: unknown) => typeof error === "object" && error !== null && "digest" in error;
/** Mensagem para a pessoa, ou null quando a página já está trocando. */
const failureText = (error: unknown, purpose: "cadastro" | "verificacao") => (isRedirect(error) ? null : isOutdated(error) ? OUTDATED_SENTENCE : ceremonyError(error instanceof Error ? error.name : undefined, purpose));

/**
 * Deixa o desafio pronto antes do toque: o Safari só abre o Face ID se a chamada acontecer logo
 * depois do gesto da pessoa, sem esperar a rede. Cada desafio é usado uma única vez.
 */
function usePreparedOptions<T>(load: () => Promise<ActionResult<{ options: T }>>) {
  const prepared = useRef<Promise<{ options?: T; error?: string | null; at: number }> | null>(null);
  const prepare = useCallback(() => {
    prepared.current = load()
      .then((r) => (r.ok ? { options: r.data?.options, at: Date.now() } : { error: r.error, at: Date.now() }))
      .catch((e: unknown) => ({ error: isRedirect(e) ? null : isOutdated(e) ? OUTDATED_SENTENCE : OFFLINE, at: 0 }));
    return prepared.current;
  }, [load]);
  const take = useCallback(async () => {
    const current = await prepared.current;
    prepared.current = null;
    return current?.options && Date.now() - current.at < FRESH_MS ? current : prepare();
  }, [prepare]);
  return { prepare, take };
}

function ErrorText({ children }: { children: string }) {
  return (
    <p className="rounded-2xl border border-danger-line bg-danger-soft px-4 py-3 text-sm text-fg" role="alert">
      {children}
    </p>
  );
}

/**
 * Botão principal da verificação: Face ID, digital, Windows Hello ou bloqueio de tela do aparelho.
 * Leva a `next` ou, com `onVerified`, avisa a tela em uso sem sair dela.
 */
export function VerifyIdentity({ next, onVerified }: { next: string; onVerified?: undefined } | { next?: undefined; onVerified: () => void }) {
  const supported = usePasskeySupport();
  const { prepare, take } = usePreparedOptions(passkeyLoginOptionsAction);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (supported) void prepare();
  }, [supported, prepare]);

  /** Devolve a mensagem de erro, ou null se deu certo (e a página já está trocando). */
  async function attempt(): Promise<string | null> {
    const ready = await take();
    if (!ready.options) return ready.error ?? null;
    const response = await startAuthentication({ optionsJSON: ready.options });
    const result = await passkeyLoginAction(response);
    if (!result.ok) return result.error;
    if (onVerified) {
      setBusy(false);
      onVerified();
      return null;
    }
    // Carga completa: o roteador ainda guarda que o painel levava a esta tela.
    window.location.assign(next);
    return null;
  }

  async function verify() {
    setBusy(true);
    setError(null);
    const failure = await attempt().catch((e: unknown) => failureText(e, "verificacao"));
    if (failure === null) return;
    setError(failure);
    setBusy(false);
    void prepare();
  }

  if (!supported) return <ErrorText>Este navegador não aceita passkeys. Use outra forma de verificação, abaixo.</ErrorText>;
  return (
    <div className="space-y-4">
      <button type="button" onClick={() => void verify()} disabled={busy} className={buttonClasses("primary", "lg", "w-full")}>
        {busy ? <Spinner /> : <Fingerprint className="size-5" aria-hidden />} Verificar identidade
      </button>
      {error && <ErrorText>{error}</ErrorText>}
    </div>
  );
}

/** Cadastra o aparelho em uso (ou outro, se o navegador oferecer). `first`: primeira forma de verificação da conta. */
export function AddPasskey({ first = false }: { first?: boolean }) {
  const supported = usePasskeySupport();
  const suggestion = useSyncExternalStore(noSubscribe, () => suggestedLabel(navigator.userAgent), () => "");
  const { prepare, take } = usePreparedOptions(passkeyRegisterOptionsAction);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [codes, setCodes] = useState<string[]>([]);
  useEffect(() => {
    if (supported) void prepare();
  }, [supported, prepare]);

  async function attempt(label: string): Promise<string | null> {
    const ready = await take();
    if (!ready.options) return ready.error ?? null;
    const response = await startRegistration({ optionsJSON: ready.options });
    const result = await passkeyRegisterAction(response, label || suggestion);
    if (!result.ok) return result.error;
    if (result.data?.recoveryCodes.length) setCodes(result.data.recoveryCodes);
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- recarga completa de propósito: atualiza a lista e o cache do roteador
    else window.location.assign("/admin/dispositivos");
    return null;
  }

  async function register(label: string) {
    setBusy(true);
    setError(null);
    const failure = await attempt(label).catch((e: unknown) => failureText(e, "cadastro"));
    if (failure === null) return;
    setError(failure);
    setBusy(false);
    void prepare();
  }

  if (codes.length > 0) {
    return (
      <div className="space-y-4">
        <RecoveryCodes codes={codes} />
        <GoToPanel />
      </div>
    );
  }
  if (!supported) return <ErrorText>Este navegador não aceita passkeys. Abra o painel no Safari, Chrome, Edge ou Samsung Internet atualizado.</ErrorText>;
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        void register(String(new FormData(e.currentTarget).get("label") ?? "").trim());
      }}
    >
      <Field label="Nome do aparelho (opcional)" htmlFor="passkey-label" hint="Só para você reconhecer na lista.">
        <Input id="passkey-label" name="label" placeholder={suggestion} maxLength={PASSKEY_LABEL_MAX} autoComplete="off" />
      </Field>
      <button type="submit" disabled={busy} className={buttonClasses("primary", first ? "lg" : "md", first ? "w-full" : undefined)}>
        {busy ? <Spinner /> : <Fingerprint className="size-5" aria-hidden />} Cadastrar este aparelho
      </button>
      {error && <ErrorText>{error}</ErrorText>}
    </form>
  );
}

/** Revoga um aparelho e, quando o navegador permite, avisa o gerenciador de senhas para esconder a passkey. */
export function RevokePasskeyButton({ id, label, last }: { id: string; label: string; last: boolean }) {
  return (
    <ConfirmButton
      size="sm"
      variant="secondary"
      ariaLabel={`Revogar ${label}`}
      confirmLabel={last ? "É o último: revogar?" : "Revogar mesmo?"}
      action={async () => {
        const result = await revokePasskeyAction(id);
        if (result.ok && result.data) void sendSignal({ signalName: "unknownCredential", rpID: window.location.hostname, credentialID: result.data.credentialId }).catch(() => {});
        return result;
      }}
    >
      Revogar
    </ConfirmButton>
  );
}
