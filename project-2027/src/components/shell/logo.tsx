import { MARK_COLORS, MARK_HALO, MARK_HEART, MARK_PULSE, MARK_STROKE, type MarkTone } from "@/lib/brand";
import { cn } from "@/lib/cn";

/**
 * Marca do PROJECT 2027: coração azul com o pulso verde. Em `tone="ouro"` é o símbolo dos pontos.
 * Mesmo desenho do ícone do app (src/lib/brand.ts). Cada uso na mesma página precisa de um `id` só seu:
 * o navegador não pinta o gradiente de um desenho escondido.
 */
export function LogoMark({ className, id = "logo", tone = "cor", halo = "var(--color-bg)" }: { className?: string; id?: string; tone?: MarkTone; /** Cor em volta do pulso: a do fundo onde a marca está. */ halo?: string }) {
  const { heart, pulse } = MARK_COLORS[tone];
  return (
    <svg viewBox="0 0 64 64" className={cn("size-9 shrink-0", className)} aria-hidden>
      <defs>
        <linearGradient id={`${id}-coracao`} x1="0.15" y1="0" x2="0.8" y2="1">
          <stop offset="0" stopColor={heart[0]} />
          <stop offset="0.5" stopColor={heart[1]} />
          <stop offset="1" stopColor={heart[2]} />
        </linearGradient>
      </defs>
      <path d={MARK_HEART} fill={`url(#${id}-coracao)`} />
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path d={MARK_PULSE} strokeWidth={MARK_HALO} style={{ stroke: halo }} />
        <path d={MARK_PULSE} strokeWidth={MARK_STROKE} style={{ stroke: tone === "cor" ? "var(--mark-pulse)" : pulse }} />
      </g>
    </svg>
  );
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn("num whitespace-nowrap text-[20px] font-bold uppercase leading-none tracking-[0.01em] text-fg", className)}>
      Project <span className="text-brand">2027</span>
    </span>
  );
}
