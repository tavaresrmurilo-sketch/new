import { cn } from "@/lib/cn";
import { BRAND, MARK_LEFT, MARK_LOBE, MARK_RISE } from "@/lib/brand";

/**
 * Marca do PROJECT 2027: coração em duas fitas (esmeralda e turquesa) cujo traço direito sobe —
 * saúde, movimento e evolução. Mesmo desenho do ícone do app (src/lib/brand.ts).
 */
export function LogoMark({ className, id = "logo" }: { className?: string; id?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={cn("size-9", className)} aria-hidden>
      <defs>
        <linearGradient id={`${id}-bg`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={BRAND.bgFrom} />
          <stop offset="1" stopColor={BRAND.bgTo} />
        </linearGradient>
        <linearGradient id={`${id}-em`} x1="0.2" y1="1" x2="0.5" y2="0">
          <stop offset="0" stopColor={BRAND.emeraldDeep} />
          <stop offset="1" stopColor={BRAND.emeraldLight} />
        </linearGradient>
        <linearGradient id={`${id}-tq`} x1="0.5" y1="1" x2="0.9" y2="0">
          <stop offset="0" stopColor={BRAND.teal} />
          <stop offset="1" stopColor={BRAND.turquoise} />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill={`url(#${id}-bg)`} />
      <rect x="0.5" y="0.5" width="63" height="63" rx="15.5" fill="none" stroke="rgb(255 255 255 / 0.10)" />
      <g fill="none" strokeWidth="7.5" strokeLinecap="round" strokeLinejoin="round">
        <path d={MARK_LEFT} stroke={`url(#${id}-em)`} />
        <path d={MARK_LOBE} stroke={`url(#${id}-tq)`} />
        <path d={MARK_RISE} stroke={`url(#${id}-tq)`} />
      </g>
    </svg>
  );
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn("num text-[19px] font-extrabold uppercase leading-none tracking-[0.04em] text-fg", className)}>
      Project <span className="text-brand">2027</span>
    </span>
  );
}
