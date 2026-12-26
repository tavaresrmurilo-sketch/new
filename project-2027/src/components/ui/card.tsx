import { ArrowRight } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import Link from "@/components/ui/link";
import { cn } from "@/lib/cn";

export function Card({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn("relative rounded-card border border-card-line bg-surface", className)}
      {...props}
    />
  );
}

/** Fundo do ícone, como nos cartões de água (azul) e de alimentação (verde) da tela Hoje. */
export function IconTile({ tone = "blue", className, children }: { tone?: "blue" | "green" | "gold" | "warn" | "danger"; className?: string; children: ReactNode }) {
  return <span className={cn("flex size-11 shrink-0 items-center justify-center rounded-xl [&>svg]:size-6", TILE[tone], className)}>{children}</span>;
}

const TILE = {
  blue: "bg-tile text-accent",
  green: "bg-tile-green text-leaf",
  gold: "bg-gold-soft text-gold",
  warn: "bg-warn-soft text-warn",
  danger: "bg-danger-soft text-danger",
} as const;

/** Alto do cartão: o ícone no seu quadrado, o título em negrito e, embaixo dele, uma linha de apoio (`label`). */
export function CardHeader({
  label,
  title,
  href,
  hrefLabel = "Ver tudo",
  action,
  icon,
  tone,
  className,
}: {
  label?: ReactNode;
  title?: ReactNode;
  href?: string;
  hrefLabel?: string;
  action?: ReactNode;
  icon?: ReactNode;
  tone?: ComponentProps<typeof IconTile>["tone"];
  className?: string;
}) {
  const heading = title ?? label;
  return (
    <div className={cn("flex flex-wrap items-start gap-x-3 gap-y-2 px-4 pt-4", className)}>
      {icon && <IconTile tone={tone}>{icon}</IconTile>}
      {/* A ação passa para a linha de baixo quando o título ficaria espremido (telas estreitas). */}
      <div className={cn("min-w-0 flex-1 basis-30", icon && "self-center")}>
        {/* Cabeçalho de verdade: quem usa leitor de tela pula de cartão em cartão. */}
        {heading && <h2 className="title line-clamp-2 break-words text-[20px] leading-tight">{heading}</h2>}
        {title && label && <p className="num text-[15px] leading-snug text-muted">{label}</p>}
      </div>
      {action}
      {href && (
        <Link
          href={href}
          className="num -my-1 -mr-2 inline-flex min-h-9 shrink-0 items-center gap-1 rounded-xl px-2 text-base font-bold text-go hover:bg-leaf-soft"
        >
          {hrefLabel}
          <ArrowRight className="size-4" strokeWidth={2.4} aria-hidden />
        </Link>
      )}
    </div>
  );
}

export function CardBody({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("px-4 pb-4 pt-3", className)} {...props} />;
}
