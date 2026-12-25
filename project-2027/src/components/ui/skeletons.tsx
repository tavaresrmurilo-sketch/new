import { cn } from "@/lib/cn";

/** Blocos de carregamento com o formato das telas (mostrados na hora, enquanto o servidor responde). */
export function SkeletonPage({ children, label = "Carregando" }: { children: React.ReactNode; label?: string }) {
  return (
    <div role="status" aria-busy="true" aria-label={label}>
      {children}
    </div>
  );
}

export function SkeletonHeader({ withNav = false }: { withNav?: boolean }) {
  return (
    <div className="mb-6">
      <div className="skeleton mb-3 h-3 w-24" />
      <div className="skeleton mb-3 h-10 w-56" />
      <div className="skeleton h-4 w-full max-w-md" />
      {withNav && (
        <div className="mt-5 flex gap-2 overflow-hidden">
          {Array.from({ length: 5 }, (_, i) => (
            <div key={i} className="skeleton h-11 w-24 shrink-0 rounded-card" />
          ))}
        </div>
      )}
    </div>
  );
}

export function SkeletonCard({ className, lines = 3 }: { className?: string; lines?: number }) {
  return (
    <div className={cn("rounded-card border border-card-line bg-surface p-4", className)}>
      <div className="skeleton mb-2 h-3 w-20" />
      <div className="skeleton mb-4 h-5 w-40" />
      {Array.from({ length: lines }, (_, i) => (
        <div key={i} className={cn("skeleton mb-2.5 h-4", i === lines - 1 ? "w-2/3" : "w-full")} />
      ))}
    </div>
  );
}
