import Link from "next/link";
import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "outline" | "soft";
export type ButtonSize = "sm" | "md" | "lg" | "icon" | "icon-sm";

const base =
  "inline-flex select-none items-center justify-center gap-2 whitespace-nowrap font-semibold transition-[background-color,border-color,color,transform,opacity] duration-200 active:scale-[0.97] disabled:pointer-events-none disabled:opacity-45";

const variants: Record<ButtonVariant, string> = {
  primary: "bg-[linear-gradient(135deg,#0c9a78_0%,#0a9099_100%)] text-white hover:brightness-110 shadow-[0_8px_24px_-12px_rgb(16_185_170/0.8)]",
  secondary: "bg-surface-3 text-fg hover:bg-surface-4",
  ghost: "text-muted hover:bg-surface-2 hover:text-fg",
  danger: "bg-danger-soft text-danger hover:bg-danger/25",
  outline: "border border-line-strong text-fg hover:border-white/25 hover:bg-surface-2",
  soft: "bg-accent-soft text-accent-bright hover:bg-accent/25",
};

const sizes: Record<ButtonSize, string> = {
  sm: "h-9 rounded-xl px-3.5 text-[13px]",
  md: "h-11 rounded-2xl px-5 text-sm",
  lg: "h-13 rounded-2xl px-6 text-[15px]",
  icon: "size-11 rounded-2xl",
  "icon-sm": "size-9 rounded-xl",
};

export function buttonClasses(variant: ButtonVariant = "primary", size: ButtonSize = "md", className?: string) {
  return cn(base, variants[variant], sizes[size], className);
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
