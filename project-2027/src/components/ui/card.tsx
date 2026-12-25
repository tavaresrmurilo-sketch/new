import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";

export function Card({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn("card-sheen relative rounded-[var(--radius-card)] border border-line bg-surface", className)}
      {...props}
    />
  );
}

export function CardHeader({
  label,
  title,
  href,
  hrefLabel = "Ver tudo",
  action,
  icon,
  className,
}: {
  label?: string;
  title?: ReactNode;
  href?: string;
  hrefLabel?: string;
  action?: ReactNode;
  icon?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex items-start justify-between gap-3 px-5 pt-5", className)}>
      <div className="min-w-0">
        {label && (
          <div className="label-caps flex items-center gap-1.5 [&>svg]:shrink-0">
            {icon}
            {label}
          </div>
        )}
        {/* Cabeçalho de verdade: quem usa leitor de tela pula de cartão em cartão. */}
        {title && <h2 className="title mt-1 line-clamp-2 break-words text-[19px] leading-snug">{title}</h2>}
      </div>
      {action}
      {href && (
        <Link
          href={href}
          className="-my-1.5 -mr-1.5 inline-flex min-h-9 shrink-0 items-center gap-0.5 rounded-xl px-2.5 text-xs font-semibold text-accent-bright hover:bg-accent-soft"
        >
          {hrefLabel}
          <ChevronRight className="size-3.5" aria-hidden />
        </Link>
      )}
    </div>
  );
}

export function CardBody({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("px-5 pb-5 pt-4", className)} {...props} />;
}
