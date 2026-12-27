"use client";

import { Play } from "lucide-react";
import { useTransition, type ReactNode } from "react";
import { toast } from "sonner";
import { startSession } from "@/app/(app)/treino/actions";
import { buttonClasses, type ButtonSize, type ButtonVariant } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { showFailure } from "@/lib/client/notices";

export function StartWorkoutButton({
  planId,
  label = "Iniciar treino",
  variant = "primary",
  size = "md",
  className,
  icon,
}: {
  planId?: string | null;
  label?: ReactNode;
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
  /** Ícone no lugar do "play" padrão (`null`: sem ícone). */
  icon?: ReactNode;
}) {
  const [pending, startTransition] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          try {
            const result = await startSession(planId ?? null);
            if (result && !result.ok) toast.error(result.error);
          } catch (error) {
            if (error && typeof error === "object" && "digest" in error) throw error;
            showFailure(error, "Não foi possível iniciar o treino.");
          }
        })
      }
      className={buttonClasses(variant, size, className)}
    >
      {pending ? <Spinner /> : icon === undefined ? <Play className="size-4 fill-current" /> : icon}
      {label}
    </button>
  );
}
