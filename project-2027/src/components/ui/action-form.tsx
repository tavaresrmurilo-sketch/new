"use client";

import { createContext, startTransition, useActionState, useContext, useEffect, useRef, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { toast } from "sonner";
import { isOutdated, keepSuccess, OUTDATED_SENTENCE, reloadApp, showFailure } from "@/lib/client/notices";
import { cn } from "@/lib/cn";
import { buttonClasses, type ButtonSize, type ButtonVariant } from "./button";
import { useSheet } from "./sheet";
import { Spinner } from "./spinner";

export type FormResult = { ok: true; message?: string; data?: unknown } | { ok: false; error: string };

const PendingContext = createContext(false);
/** Último erro do envio (null durante uma nova tentativa). `n` muda a cada tentativa. */
const ErrorContext = createContext<{ n: number; error: string; outdated: boolean } | null>(null);

/** Erro do envio, dentro do formulário e até a próxima tentativa. Usado com inlineErrors="aqui". */
export function FormError() {
  const problem = useContext(ErrorContext);
  if (!problem) return null;
  return (
    <p key={problem.n} className="rounded-2xl border border-danger-line bg-danger-soft px-4 py-3 text-sm leading-relaxed text-fg" role="alert">
      {problem.outdated ? OUTDATED_SENTENCE : problem.error}
      {problem.outdated && (
        <button type="button" onClick={reloadApp} className="ml-1 font-semibold underline underline-offset-4">
          Recarregar
        </button>
      )}
    </p>
  );
}

/**
 * Formulário ligado a uma Server Action. Mostra o retorno como aviso (toast),
 * preserva o que foi digitado quando há erro e pode limpar/fechar ao concluir.
 */
export function ActionForm({
  action,
  children,
  className,
  onSuccess,
  resetOnSuccess = false,
  confirmMessage,
  id,
  keepOpen = false,
  onSubmitStart,
  inlineErrors = false,
}: {
  action: (formData: FormData) => Promise<FormResult | void>;
  children: ReactNode;
  className?: string;
  onSuccess?: (result: FormResult) => void;
  resetOnSuccess?: boolean;
  confirmMessage?: string;
  id?: string;
  /** Dentro de um painel, fecha ao concluir com sucesso (padrão: sim). */
  keepOpen?: boolean;
  /** Chamado a cada envio, antes da ação (ex.: tirar da tela avisos da tentativa anterior). */
  onSubmitStart?: () => void;
  /**
   * Mostra o erro dentro do formulário, até a próxima tentativa (o aviso comum some em segundos):
   * no fim dele ou, com "aqui", onde estiver o <FormError />.
   */
  inlineErrors?: boolean | "aqui";
}) {
  const sheet = useSheet();
  const formRef = useRef<HTMLFormElement>(null);
  const [state, dispatch, pending] = useActionState<{ n: number; result: FormResult | null; cause?: unknown }, FormData>(
    async (prev, formData) => {
      try {
        const result: FormResult = (await action(formData)) ?? { ok: true };
        if (result.ok && result.message) keepSuccess(result.message);
        return { n: prev.n + 1, result };
      } catch (error) {
        // Redirecionamentos do Next.js são lançados como erro e devem seguir adiante.
        if (error && typeof error === "object" && "digest" in error) throw error;
        return { n: prev.n + 1, result: { ok: false, error: "Não foi possível concluir. Tente novamente." }, cause: error };
      }
    },
    { n: 0, result: null },
  );

  const onSuccessRef = useRef(onSuccess);
  useEffect(() => {
    onSuccessRef.current = onSuccess;
  });

  useEffect(() => {
    const result = state.result;
    if (!result) return;
    if (result.ok) {
      if (result.message) toast.success(result.message);
      if (resetOnSuccess) formRef.current?.reset();
      onSuccessRef.current?.(result);
      if (!keepOpen) sheet?.close();
    } else if (!inlineErrors) {
      showFailure(state.cause, result.error);
    }
  }, [state, resetOnSuccess, keepOpen, sheet, inlineErrors]);

  const problem = inlineErrors && !pending && state.result?.ok === false ? { n: state.n, error: state.result.error, outdated: isOutdated(state.cause) } : null;

  return (
    <PendingContext.Provider value={pending}>
      <form
        id={id}
        ref={formRef}
        className={className}
        onSubmit={(event) => {
          event.preventDefault();
          if (pending) return;
          if (confirmMessage && !window.confirm(confirmMessage)) return;
          const formData = new FormData(event.currentTarget);
          const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
          if (submitter?.name) formData.set(submitter.name, submitter.value);
          onSubmitStart?.();
          startTransition(() => dispatch(formData));
        }}
      >
        <ErrorContext.Provider value={problem}>
          {children}
          {inlineErrors === true && <FormError />}
        </ErrorContext.Provider>
      </form>
    </PendingContext.Provider>
  );
}

export function useFormPending(): boolean {
  const ctx = useContext(PendingContext);
  const { pending } = useFormStatus();
  return ctx || pending;
}

export function SubmitButton({
  children,
  variant = "primary",
  size = "md",
  className,
  name,
  value,
  disabled,
  form,
}: {
  children: ReactNode;
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
  name?: string;
  value?: string;
  disabled?: boolean;
  form?: string;
}) {
  const pending = useFormPending();
  return (
    <button
      type="submit"
      name={name}
      value={value}
      form={form}
      disabled={disabled || pending}
      aria-busy={pending}
      className={cn(buttonClasses(variant, size, className), "relative")}
    >
      <span className={cn("inline-flex items-center gap-2", pending && "opacity-0")}>{children}</span>
      {pending && (
        <span className="absolute inset-0 flex items-center justify-center">
          <Spinner className="size-4" />
        </span>
      )}
    </button>
  );
}
