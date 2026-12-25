"use client";

import { Check, ChevronDown } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";

/**
 * Um item da rotina: o resumo sempre à vista, a ação rápida ao lado e os detalhes ao tocar. Os detalhes
 * só entram na página quando abertos. Com `anchor`, um link para a âncora (ex.: /hoje#habitos) abre o cartão.
 */
export function RoutineCard({
  time,
  icon,
  title,
  summary,
  done = false,
  past = false,
  now = false,
  dense = false,
  defaultOpen = false,
  anchor,
  action,
  children,
}: {
  time?: string;
  icon: ReactNode;
  title: string;
  summary?: ReactNode;
  /** Feito: o ícone vira um "certo" verde. */
  done?: boolean;
  /** Já passou: fica mais discreto. */
  past?: boolean;
  now?: boolean;
  /** Já passou e está feito: uma linha só, para o que falta ficar mais perto. */
  dense?: boolean;
  defaultOpen?: boolean;
  anchor?: string;
  action?: ReactNode;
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
    <div
      ref={ref}
      id={anchor}
      className={cn(
        "scroll-mt-6 rounded-2xl border transition-colors",
        now && !done ? "border-leaf-line bg-leaf-soft" : "border-line bg-surface",
        open && !now && "border-line-strong",
      )}
    >
      <div className="flex items-center">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-controls={panelId}
          className={cn("flex min-w-0 flex-1 items-center rounded-2xl pl-3 text-left", dense ? "min-h-11 gap-2.5 py-1" : "min-h-14 gap-3 py-2.5", action ? "pr-1.5" : "pr-3")}
        >
          <span
            className={cn(
              "hidden shrink-0 items-center justify-center min-[360px]:flex",
              dense ? "size-7 rounded-lg [&>svg]:size-4" : "size-9 rounded-xl [&>svg]:size-[18px]",
              done ? "bg-ok-soft text-ok" : past ? "bg-surface-2 text-dim" : "bg-accent-soft text-accent-bright",
            )}
            aria-hidden
          >
            {done ? <Check strokeWidth={2.6} /> : icon}
          </span>
          <span className={cn("min-w-0 flex-1", dense && "truncate")}>
            <span className={cn("text-[15px] font-bold leading-snug", !dense && "block", past ? "text-muted" : "text-fg")}>
              {time && <span className="sr-only">{time}, </span>}
              {title}
              {done && <span className="sr-only"> (feito)</span>}
            </span>
            {summary && <span className={dense ? "ml-2 text-[13px] text-muted" : "mt-0.5 block truncate text-[13px] leading-snug text-muted"}>{summary}</span>}
          </span>
          <ChevronDown className={cn("size-[18px] shrink-0 text-dim transition-transform duration-200 motion-reduce:transition-none", open && "rotate-180")} aria-hidden />
        </button>
        {action && <div className="shrink-0 pr-2">{action}</div>}
      </div>
      <div id={panelId} hidden={!open}>
        {open && <div className="card-enter border-t border-line px-3.5 pb-4 pt-3.5">{children}</div>}
      </div>
    </div>
  );
}
