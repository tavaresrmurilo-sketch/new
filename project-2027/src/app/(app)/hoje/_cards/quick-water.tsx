"use client";

import { Droplet } from "lucide-react";
import { useTransition } from "react";
import { toast } from "sonner";
import { haptic } from "@/lib/client/timer";
import { registerWater } from "@/lib/client/water-queue";
import type { WaterContainer } from "@/lib/hydration";

/** "Água" das ações rápidas: registra o recipiente principal (funciona sem internet, com fila). */
export function QuickWaterButton({ container, className, iconClassName }: { container: WaterContainer; className: string; iconClassName: string }) {
  const [pending, startTransition] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      aria-label={`Registrar ${container.ml} ml de água (${container.label})`}
      onClick={() => {
        haptic(12);
        startTransition(async () => {
          const result = await registerWater(container.ml);
          if (!result.ok) toast.error(result.error);
          else toast.success(result.message ?? `+${container.ml} ml de água`);
        });
      }}
      className={className}
    >
      <span className={iconClassName}>
        <Droplet className="size-4" aria-hidden />
      </span>
      <span aria-hidden>+{container.ml} ml</span>
    </button>
  );
}
