import { cn } from "@/lib/cn";

const MEDAL_STYLE = {
  ouro: { from: "#fbe39a", via: "#f2c14e", to: "#a8781c", ribbon: "#2f7cff", label: "Ouro" },
  prata: { from: "#f4f7fb", via: "#c8d0da", to: "#7d8794", ribbon: "#2f7cff", label: "Prata" },
  bronze: { from: "#f3c39d", via: "#d08a58", to: "#7c4723", ribbon: "#2f7cff", label: "Bronze" },
} as const;

export type MedalType = keyof typeof MEDAL_STYLE;

export function isMedal(value: string | null | undefined): value is MedalType {
  return value === "ouro" || value === "prata" || value === "bronze";
}

/** Medalha desenhada em SVG (fita + disco com relevo), sem imagens externas. */
export function MedalDisc({ type, size = 64, className, placement }: { type: MedalType; size?: number; className?: string; placement?: number | null }) {
  const s = MEDAL_STYLE[type];
  const id = `m-${type}`;
  return (
    <svg width={size} height={size * 1.25} viewBox="0 0 80 100" className={cn("shrink-0 drop-shadow-[0_8px_18px_rgba(0,0,0,0.55)]", className)} role="img" aria-label={`Medalha de ${s.label.toLowerCase()}`}>
      <defs>
        <linearGradient id={`${id}-g`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={s.from} />
          <stop offset="55%" stopColor={s.via} />
          <stop offset="100%" stopColor={s.to} />
        </linearGradient>
        <linearGradient id={`${id}-r`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#1e57c8" />
          <stop offset="100%" stopColor={s.ribbon} />
        </linearGradient>
      </defs>
      <path d="M22 0h14l10 34H32z" fill={`url(#${id}-r)`} />
      <path d="M58 0H44L34 34h14z" fill="#64a6ff" opacity="0.9" />
      <circle cx="40" cy="64" r="30" fill={`url(#${id}-g)`} />
      <circle cx="40" cy="64" r="23" fill="none" stroke="rgba(255,255,255,0.45)" strokeWidth="1.5" />
      <circle cx="40" cy="64" r="30" fill="none" stroke="rgba(0,0,0,0.25)" strokeWidth="1" />
      <text x="40" y="72" textAnchor="middle" fontFamily="var(--font-barlow-condensed)" fontWeight="700" fontSize="24" fill="rgba(0,0,0,0.55)">
        {placement ?? (type === "ouro" ? 1 : type === "prata" ? 2 : 3)}
      </text>
    </svg>
  );
}

export const MEDAL_LABEL: Record<MedalType, string> = { ouro: "Ouro", prata: "Prata", bronze: "Bronze" };
