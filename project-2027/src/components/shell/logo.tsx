import { MARK_HEART, MARK_PULSE, MARK_STROKE, MARK_STROKE_SMALL, pulseStroke, WORDMARK, type MarkTone } from "@/lib/brand";
import { cn } from "@/lib/cn";

/**
 * Marca do NEXVITA: coração azul em contorno com o pulso verde em "N". Em `tone="ouro"` é o símbolo dos
 * pontos. Mesmo desenho do ícone do app (src/lib/brand.ts). `small` engrossa o traço, para usos com menos
 * de 24 pixels.
 */
export function LogoMark({ className, tone = "cor", small = false }: { className?: string; tone?: MarkTone; small?: boolean }) {
  const stroke = small ? MARK_STROKE_SMALL : MARK_STROKE;
  return (
    <svg viewBox="0 0 64 64" className={cn("size-9 shrink-0", className)} fill="none" aria-hidden data-mark={tone}>
      <path d={MARK_PULSE} strokeWidth={pulseStroke(stroke)} strokeLinejoin="round" stroke={tone === "cor" ? "var(--mark-pulse)" : "var(--mark-gold)"} />
      <path d={MARK_HEART} strokeWidth={stroke} stroke={tone === "cor" ? "var(--mark-heart)" : "var(--mark-gold)"} />
    </svg>
  );
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn("num whitespace-nowrap text-[18px] font-bold leading-none text-fg", className)}>
      {WORDMARK[0]}
      <span className="text-brand">{WORDMARK[1]}</span>
    </span>
  );
}

/**
 * A marca completa, como no alto da referência: o coração, uma divisória fina e o nome. Mede-se na unidade
 * da tela (`--u`); para outro tamanho, troque essa unidade em volta: `className="[--u:0.42px]"`.
 */
export function BrandLockup({ className }: { className?: string }) {
  return (
    <span className={cn("flex items-start", className)}>
      <LogoMark className="u-size-90" />
      <span className="u-ml-23 u-mt-14 u-h-52 shrink-0 border-l border-line" aria-hidden />
      <Wordmark className="u-ml-25 u-mt-12 u-text-53" />
    </span>
  );
}
