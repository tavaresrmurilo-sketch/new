import Link from "next/link";
import { cn } from "@/lib/cn";

/** Escolha entre poucas opções que mudam o endereço (ex.: o período de um relatório). No celular ocupa a largura toda. */
export function SegmentNav({ label, items, className }: { label: string; items: Array<{ href: string; label: string; active: boolean }>; className?: string }) {
  return (
    <nav aria-label={label} className={cn("flex gap-1 rounded-2xl border border-line bg-surface p-1 sm:w-max", className)}>
      {items.map((t) => (
        <Link
          key={t.label}
          href={t.href}
          scroll={false}
          aria-current={t.active ? "page" : undefined}
          className={cn(
            "flex min-h-10 flex-1 items-center justify-center whitespace-nowrap rounded-xl px-1.5 text-sm font-semibold transition-colors sm:px-4",
            t.active ? "bg-surface-3 text-fg" : "text-muted hover:text-fg",
          )}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
