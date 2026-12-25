import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
  compact = false,
}: {
  icon?: ReactNode;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
  compact?: boolean;
}) {
  return (
    <div className={cn("flex flex-col items-center text-center", compact ? "px-4 py-6" : "px-6 py-12", className)}>
      {icon && (
        <div className="mb-4 flex size-13 items-center justify-center rounded-xl bg-tile text-accent [&_svg]:size-6">
          {icon}
        </div>
      )}
      <p className="title text-[19px] leading-snug">{title}</p>
      {description && <p className="mt-1 max-w-sm text-[15px] leading-relaxed text-muted">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
