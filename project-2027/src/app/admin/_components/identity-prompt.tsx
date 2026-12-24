"use client";

import { useCallback, useRef, useState } from "react";
import { Sheet } from "@/components/ui/sheet";
import { MfaVerifyForm } from "./mfa-forms";
import { VerifyIdentity } from "./passkey-client";

export type IdentityMethods = { passkey: boolean; app: boolean; codes: boolean };

/**
 * Confirma a identidade por cima da tela em uso: o que a pessoa digitou continua lá, e quem pediu a
 * confirmação segue de onde parou. `ask` responde true (confirmada) ou false (a pessoa desistiu).
 */
export function useIdentityPrompt({ passkey, app, codes }: IdentityMethods) {
  const [open, setOpen] = useState(false);
  const waiting = useRef<((confirmed: boolean) => void) | null>(null);
  const settle = useCallback((confirmed: boolean) => {
    waiting.current?.(confirmed);
    waiting.current = null;
    setOpen(false);
  }, []);
  const cancel = useCallback(() => settle(false), [settle]);
  const confirm = useCallback(() => settle(true), [settle]);
  const ask = useCallback(
    () =>
      new Promise<boolean>((resolve) => {
        waiting.current?.(false);
        waiting.current = resolve;
        setOpen(true);
      }),
    [],
  );

  const code = (app || codes) && <MfaVerifyForm primary={!passkey} app={app} onVerified={confirm} />;
  const prompt = (
    <Sheet open={open} onClose={cancel} title="Confirme que é você" description="O que você já fez nesta tela continua aqui. A confirmação vale por 10 minutos.">
      <div className="space-y-4">
        {passkey && <VerifyIdentity onVerified={confirm} />}
        {passkey && code ? (
          <details>
            <summary className="cursor-pointer list-none text-sm font-semibold text-accent-bright underline underline-offset-2 marker:content-none">Usar um código</summary>
            <div className="mt-4">{code}</div>
          </details>
        ) : (
          code
        )}
      </div>
    </Sheet>
  );
  return { ask, prompt };
}
