"use client";

import { useEffect, useState, useTransition, type ReactNode } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import { buttonClasses, type ButtonSize, type ButtonVariant } from "./button";
import { Spinner } from "./spinner";

type Result = { ok: true; message?: string } | { ok: false; error: string } | void;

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
          const result = await action();
          if (result && !result.ok) toast.error(result.error);
          else if (result && result.ok && result.message) toast.success(result.message);
        });
      }}
      className={cn(buttonClasses(armed ? "danger" : variant, size, className))}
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
}: {
  action: () => Promise<Result>;
  children: ReactNode;
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
  ariaLabel?: string;
  title?: string;
}) {
  const [pending, startTransition] = useTransition();
  return (
    <button
      type="button"
      aria-label={ariaLabel}
      title={title}
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await action();
          if (result && !result.ok) toast.error(result.error);
          else if (result && result.ok && result.message) toast.success(result.message);
        })
      }
      className={buttonClasses(variant, size, className)}
    >
      {pending ? <Spinner /> : children}
    </button>
  );
}
