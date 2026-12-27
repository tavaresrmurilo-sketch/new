"use client";

import { useEffect, useState, useTransition, type ReactNode } from "react";
import { toast } from "sonner";
import { showFailure, showSuccess } from "@/lib/client/notices";
import { buttonClasses, type ButtonSize, type ButtonVariant } from "./button";
import { useSheet } from "./sheet";
import { Spinner } from "./spinner";

type Result = { ok: true; message?: string } | { ok: false; error: string } | void;

/** Executa a ação mostrando o retorno; redirecionamentos do Next.js seguem adiante. Retorna se deu certo. */
async function runAction(action: () => Promise<Result>): Promise<boolean> {
  try {
    const result = await action();
    if (result && !result.ok) {
      toast.error(result.error);
      return false;
    }
    if (result && result.ok && result.message) showSuccess(result.message);
    return true;
  } catch (error) {
    if (error && typeof error === "object" && "digest" in error) throw error;
    showFailure(error, "Não foi possível concluir. Verifique a conexão e tente novamente.");
    return false;
  }
}

/**
 * Botão de ação com confirmação em dois toques (sem pop-up): o primeiro toque pede
 * confirmação, o segundo executa. Ideal para excluir itens no celular.
 */
export function ConfirmButton({
  action,
  children,
  confirmLabel = "Confirmar",
  variant = "ghost",
  size = "sm",
  className,
  ariaLabel,
  skipConfirm = false,
}: {
  action: () => Promise<Result>;
  children: ReactNode;
  confirmLabel?: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
  ariaLabel?: string;
  skipConfirm?: boolean;
}) {
  const [armed, setArmed] = useState(false);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 3500);
    return () => clearTimeout(t);
  }, [armed]);

  return (
    <button
      type="button"
      aria-label={armed ? confirmLabel : ariaLabel}
      disabled={pending}
      onClick={() => {
        if (!armed && !skipConfirm) {
          setArmed(true);
          return;
        }
        setArmed(false);
        startTransition(async () => {
          await runAction(action);
        });
      }}
      className={buttonClasses(armed ? "danger" : variant === "ghost" ? "quiet" : variant, size, className)}
    >
      {pending ? <Spinner /> : armed ? confirmLabel : children}
    </button>
  );
}

/** Botão que executa uma Server Action direta (sem confirmação), com estado de carregamento. */
export function ActionButton({
  action,
  children,
  variant = "secondary",
  size = "sm",
  className,
  ariaLabel,
  title,
  closeSheet = false,
}: {
  action: () => Promise<Result>;
  children: ReactNode;
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
  ariaLabel?: string;
  title?: string;
  /** Dentro de uma folha (Sheet), fecha a folha quando a ação dá certo. */
  closeSheet?: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const sheet = useSheet();
  return (
    <button
      type="button"
      aria-label={ariaLabel}
      title={title}
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const ok = await runAction(action);
          if (ok && closeSheet) sheet?.close();
        })
      }
      className={buttonClasses(variant, size, className)}
    >
      {pending ? <Spinner /> : children}
    </button>
  );
}
