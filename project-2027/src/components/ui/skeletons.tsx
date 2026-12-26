import { cn } from "@/lib/cn";

/** Blocos de carregamento com o formato das telas (mostrados na hora, enquanto o servidor responde). */
export function SkeletonPage({ children, label = "Carregando" }: { children: React.ReactNode; label?: string }) {
  return (
    <div role="status" aria-busy="true" aria-label={label}>
      {children}
    </div>
  );
}

/** O alto de uma tela (ui/page-header.tsx), com as mesmas medidas, enquanto o título não chega. */
export function SkeletonHeader() {
  return (
    <div className="mb-5 px-1">
      <div className="mb-0.5 flex h-5.5 items-center">
        <div className="skeleton h-3 w-24" />
      </div>
      <div className="skeleton h-8 w-52" />
      <div className="mt-1.5 flex h-6 items-center">
        <div className="skeleton h-4 w-full max-w-md" />
      </div>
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
