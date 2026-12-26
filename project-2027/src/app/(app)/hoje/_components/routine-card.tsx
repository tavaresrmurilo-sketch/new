"use client";

import { Check } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { ChevronIcon } from "@/components/ui/symbols";
import { cn } from "@/lib/cn";

/**
 * Um cartão da rotina, nas medidas da referência: ícone, horário em negrito (ou outro número), divisória e
 * nome. Aberto, mostra os detalhes e as ações. Os detalhes só entram na página quando abertos. Com `anchor`,
 * um link para a âncora (ex.: /hoje#habitos) abre o cartão.
 */
export function RoutineCard({
  lead,
  icon,
  tone = "azul",
  name,
  done = false,
  defaultOpen = false,
  anchor,
  children,
}: {
  /** Em negrito, antes da divisória: o horário, ou quanto já foi feito. */
  lead?: ReactNode;
  icon: ReactNode;
  tone?: "azul" | "verde" | "marinho";
  name: string;
  /** Feito: o ícone vira um "certo" verde. */
  done?: boolean;
  defaultOpen?: boolean;
  anchor?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const panelId = useId();
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!anchor) return;
    const follow = () => {
      if (location.hash !== `#${anchor}`) return;
      setOpen(true);
      ref.current?.scrollIntoView({ block: "start" });
    };
    const frame = requestAnimationFrame(follow);
    addEventListener("hashchange", follow);
    return () => {
      cancelAnimationFrame(frame);
      removeEventListener("hashchange", follow);
    };
  }, [anchor]);

  return (
    <div ref={ref} id={anchor} className={cn("u-rounded-20 scroll-mt-6 border border-card-line", open ? "card-open" : "bg-surface")} data-open={open}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={panelId}
        className={cn("tap-area u-rounded-20 u-pl-24 u-pr-31 u-pt-9 relative flex w-full items-center text-left", open ? "u-min-h-108 u-pb-13" : "u-min-h-88 u-pb-9")}
      >
        <span className={cn("u-rounded-13 flex shrink-0 items-center justify-center", open ? "u-w-90 u-h-70" : "u-w-86 u-h-66", done || tone === "verde" ? "bg-tile-green" : "bg-tile", done ? "text-leaf" : TONE[tone])} aria-hidden>
          {done ? <Check className="u-size-50" strokeWidth={3} /> : icon}
        </span>
        {lead != null && (
          <>
            <span className="num u-ml-25 u-text-46 shrink-0 whitespace-nowrap font-bold leading-none text-fg" data-lead>
              {lead}
            </span>
            <span className="u-ml-29 u-h-56 shrink-0 border-l border-card-line" aria-hidden />
          </>
        )}
        <span className={cn("num u-text-42 u-pt-5 line-clamp-2 min-w-0 flex-1 break-words leading-[1.12] text-fg", lead != null ? "u-ml-28" : "u-ml-25")}>
          {lead != null && <span className="sr-only">, </span>}
          {name}
          {done && <span className="sr-only"> (feito)</span>}
        </span>
        <ChevronIcon className={cn("u-ml-16 u-size-44 text-leaf transition-transform duration-200 motion-reduce:transition-none", open && "rotate-180")} />
      </button>
      <div id={panelId} hidden={!open}>
        {open && (
          <div className="card-enter u-pl-29 u-pr-26 u-pb-26">
            <div className="border-t border-line" />
            <div className="u-pt-18">{children}</div>
          </div>
        )}
      </div>
    </div>
  );
}

const TONE = { azul: "text-accent", verde: "text-leaf", marinho: "text-tile-ink" } as const;
