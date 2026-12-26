"use client";

import { AnimatePresence, m, useDragControls, type PanInfo } from "framer-motion";
import { X } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/cn";
import { buttonClasses, type ButtonSize, type ButtonVariant } from "./button";

const SheetContext = createContext<{ close: () => void } | null>(null);

export function useSheet() {
  return useContext(SheetContext);
}

const DESKTOP_QUERY = "(min-width: 640px)";

function subscribeDesktop(onChange: () => void) {
  const mq = window.matchMedia(DESKTOP_QUERY);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

function useIsDesktop() {
  return useSyncExternalStore(subscribeDesktop, () => window.matchMedia(DESKTOP_QUERY).matches, () => false);
}

const noSubscribe = () => () => {};

/** true só no navegador (o portal precisa do document). */
function useIsClient() {
  return useSyncExternalStore(noSubscribe, () => true, () => false);
}

/** Painel: sobe de baixo no celular (arraste para fechar) e vira diálogo central no computador. */
/**
 * Altura do teclado virtual no iPhone: o Safari não redimensiona a tela quando o teclado abre,
 * então a folha sobe por essa altura para os campos do fim continuarem visíveis. No Android o
 * viewport já encolhe (interactive-widget=resizes-content) e o valor fica 0.
 */
function useKeyboardInset(active: boolean): number {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const vv = typeof window === "undefined" ? undefined : window.visualViewport;
    if (!active || !vv) return;
    const update = () => setInset(Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)));
    const frame = requestAnimationFrame(update);
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    return () => {
      cancelAnimationFrame(frame);
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
      setInset(0);
    };
  }, [active]);
  return inset;
}

export function Sheet({
  open,
  onClose,
  title,
  description,
  children,
  wide = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: ReactNode;
  children: ReactNode;
  wide?: boolean;
}) {
  const desktop = useIsDesktop();
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const mounted = useIsClient();
  const dragControls = useDragControls();
  const keyboard = useKeyboardInset(open && !desktop);

  useEffect(() => {
    if (!open) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "Tab" && panelRef.current) {
        const focusables = panelRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select, textarea, [tabindex]:not([tabindex="-1"])',
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey);
    const t = setTimeout(() => {
      // Num aparelho lento, a pessoa já pode ter tocado num campo: o cursor continua onde ela pôs.
      if (panelRef.current?.contains(document.activeElement)) return;
      const target = panelRef.current?.querySelector<HTMLElement>("[data-autofocus], input:not([type=hidden]), textarea, select");
      (target ?? panelRef.current)?.focus({ preventScroll: true });
    }, 60);
    return () => {
      clearTimeout(t);
      document.body.style.overflow = overflow;
      document.removeEventListener("keydown", onKey);
      previouslyFocused?.focus?.({ preventScroll: true });
    };
  }, [open, onClose]);

  const onDragEnd = (_: unknown, info: PanInfo) => {
    if (info.offset.y > 120 || info.velocity.y > 600) onClose();
  };

  if (!mounted) return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[70] flex items-end justify-center sm:items-center sm:p-6" style={keyboard > 0 ? { paddingBottom: keyboard } : undefined}>
          <m.div
            className="absolute inset-0 bg-[#020245]/50 backdrop-blur-[2px]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
            aria-hidden
          />
          <m.div
            ref={panelRef}
            style={keyboard > 0 ? ({ "--kb": `${keyboard}px` } as CSSProperties) : undefined}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            tabIndex={-1}
            className={cn(
              "relative flex max-h-[92dvh] w-full flex-col overflow-hidden border border-card-line bg-surface shadow-2xl outline-none",
              keyboard > 0 && "max-h-[calc(100dvh-var(--kb)-12px)]",
              "rounded-t-[16px] sm:rounded-[14px]",
              wide ? "sm:max-w-2xl" : "sm:max-w-lg",
            )}
            initial={desktop ? { opacity: 0, scale: 0.96, y: 12 } : { y: "100%" }}
            animate={desktop ? { opacity: 1, scale: 1, y: 0 } : { y: 0 }}
            exit={desktop ? { opacity: 0, scale: 0.97, y: 8 } : { y: "100%" }}
            transition={{ type: "spring", damping: 34, stiffness: 380, mass: 0.9 }}
            drag={desktop ? false : "y"}
            dragControls={dragControls}
            dragListener={false}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.7 }}
            onDragEnd={onDragEnd}
          >
            <div
              className="flex shrink-0 cursor-grab touch-none justify-center pb-1 pt-3 active:cursor-grabbing sm:hidden"
              onPointerDown={(e) => dragControls.start(e)}
              aria-hidden
            >
              <span className="h-1.5 w-10 rounded-full bg-surface-4" />
            </div>
            <div className="flex shrink-0 items-start justify-between gap-4 px-5 pb-2 pt-2 sm:pt-5">
              <div className="min-w-0">
                <h2 id={titleId} className="title text-[25px] leading-tight">
                  {title}
                </h2>
                {description && <p className="mt-1 text-[15px] leading-relaxed text-muted">{description}</p>}
              </div>
              <button
                type="button"
                onClick={onClose}
                className="-mr-2 flex size-10 shrink-0 items-center justify-center rounded-xl text-accent hover:bg-surface-3"
                aria-label="Fechar"
              >
                <X className="size-5" />
              </button>
            </div>
            <SheetContext.Provider value={{ close: onClose }}>
              <div className="overflow-y-auto overscroll-contain px-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-3">{children}</div>
            </SheetContext.Provider>
          </m.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

/** Botão que abre um painel com conteúdo (geralmente um formulário que fecha ao salvar). */
export function SheetButton({
  children,
  label,
  icon,
  title,
  description,
  variant = "primary",
  size = "md",
  className,
  ariaLabel,
  wide,
  defaultOpen = false,
}: {
  children: ReactNode;
  defaultOpen?: boolean;
  label?: ReactNode;
  icon?: ReactNode;
  title: string;
  description?: ReactNode;
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
  ariaLabel?: string;
  wide?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const close = useCallback(() => setOpen(false), []);
  return (
    <>
      <button
        type="button"
        aria-label={ariaLabel}
        onClick={() => setOpen(true)}
        className={buttonClasses(variant, size, className)}
      >
        {icon}
        {label}
      </button>
      <Sheet open={open} onClose={close} title={title} description={description} wide={wide}>
        {children}
      </Sheet>
    </>
  );
}
