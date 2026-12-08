import { cn } from "@/lib/cn";

/** Marca do PROJECT 2027: a trajetória de um salto entrando na água. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={cn("size-9", className)} aria-hidden>
      <rect width="64" height="64" rx="16" fill="#0b0c0e" />
      <rect x="0.5" y="0.5" width="63" height="63" rx="15.5" fill="none" stroke="rgb(255 255 255 / 0.12)" />
      <path d="M13 45C17 17 37 9 45 44" fill="none" stroke="#2f7cff" strokeWidth="5" strokeLinecap="round" />
      <circle cx="27.5" cy="16.5" r="4" fill="#f4f5f7" />
      <path d="M12 51.5h40" stroke="rgb(255 255 255 / 0.35)" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn("num text-[19px] font-extrabold uppercase leading-none tracking-[0.04em] text-fg", className)}>
      Project <span className="text-accent">2027</span>
    </span>
  );
}
