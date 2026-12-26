import Link from "@/components/ui/link";
import { cn } from "@/lib/cn";

/** Escolha entre poucas opções que mudam o endereço (ex.: o período de um relatório). No celular ocupa a largura toda. */
export function SegmentNav({ label, items, className }: { label: string; items: Array<{ href: string; label: string; active: boolean }>; className?: string }) {
  return (
    <nav aria-label={label} className={cn("flex gap-1 rounded-card border border-card-line bg-surface p-1 sm:w-max", className)}>
      {items.map((t) => (
        <Link
          key={t.label}
          href={t.href}
          scroll={false}
          aria-current={t.active ? "page" : undefined}
          className={cn(
            "num flex min-h-10 flex-1 items-center justify-center whitespace-nowrap rounded-lg border px-1.5 text-base transition-colors sm:px-4",
            t.active ? "border-accent-line bg-accent-soft font-bold text-accent-bright" : "border-transparent text-fg hover:bg-surface-2",
          )}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
