import type { ComponentProps } from "react";
import Link from "@/components/ui/link";
import { cn } from "@/lib/cn";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "quiet" | "danger" | "outline" | "soft" | "link";
export type ButtonSize = "sm" | "md" | "lg" | "icon" | "icon-sm" | "card" | "card-link";

const base =
  "inline-flex select-none items-center justify-center gap-2 whitespace-nowrap font-bold [font-size-adjust:none] [&>svg]:shrink-0 transition-[background-color,border-color,color,transform,opacity] duration-200 active:scale-[0.97] disabled:pointer-events-none disabled:opacity-45";

const variants: Record<ButtonVariant, string> = {
  primary: "bg-go-solid text-white hover:brightness-110",
  secondary: "border border-line-strong bg-surface text-fg hover:bg-surface-2",
  ghost: "text-go hover:bg-leaf-soft",
  // Ações neutras (ícones sozinhos, excluir, desconectar): azul-marinho. O verde fica para seguir em frente.
  quiet: "text-nav hover:bg-surface-3",
  danger: "bg-danger-soft text-danger hover:brightness-95",
  outline: "border border-line-strong text-fg hover:bg-surface-2",
  soft: "border border-accent-line bg-accent-soft text-fg hover:bg-surface-4",
  link: "text-go underline-offset-4 hover:underline",
};

const sizes: Record<ButtonSize, string> = {
  sm: "h-9 rounded-xl px-3 text-base",
  md: "h-11 rounded-2xl px-4 text-[19px]",
  lg: "h-13 rounded-2xl px-6 text-[20px]",
  icon: "size-11 rounded-2xl",
  "icon-sm": "size-9 rounded-xl",
  // Nos cartões da tela Hoje, nas medidas da referência: o botão verde e o link ao lado. O desenho é mais baixo
  // do que um dedo, por isso a área de toque é maior; a letra nunca fica pequena demais para o verde vivo.
  card: "relative tap-area u-h-81 u-min-w-404 u-rounded-20 u-px-30 u-pb-4 text-[length:max(18.7px,calc(46*var(--u)))] leading-none",
  "card-link": "relative tap-area u-text-39 leading-none",
};

export function buttonClasses(variant: ButtonVariant = "primary", size: ButtonSize = "md", className?: string) {
  const look = variant === "ghost" && (size === "icon" || size === "icon-sm") ? "quiet" : variant;
  // O verde vivo da marca só tem contraste suficiente com letras grandes: o botão pequeno usa um tom acima.
  return cn(base, variants[look], variant === "primary" && size !== "sm" && "bg-go-fill", sizes[size], className);
}

export function Button({
  variant = "primary",
  size = "md",
  className,
  type = "button",
  ...props
}: ComponentProps<"button"> & { variant?: ButtonVariant; size?: ButtonSize }) {
  return <button type={type} className={buttonClasses(variant, size, className)} {...props} />;
}

export function LinkButton({
  variant = "primary",
  size = "md",
  className,
  ...props
}: ComponentProps<typeof Link> & { variant?: ButtonVariant; size?: ButtonSize }) {
  return <Link className={buttonClasses(variant, size, className)} {...props} />;
}
