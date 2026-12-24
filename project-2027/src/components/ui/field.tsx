import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";

const control =
  "w-full rounded-2xl border border-line bg-surface-2 px-4 text-base text-fg placeholder:text-dim transition-colors duration-150 hover:border-line-strong focus:border-accent focus:bg-surface-3 focus:outline-none disabled:opacity-50";

export function Label({ className, ...props }: ComponentProps<"label">) {
  return <label className={cn("mb-1.5 block text-[13px] font-medium text-muted", className)} {...props} />;
}

export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input className={cn(control, "h-12", className)} {...props} />;
}

export function Textarea({ className, rows = 3, ...props }: ComponentProps<"textarea">) {
  return <textarea rows={rows} className={cn(control, "resize-y py-3 leading-relaxed", className)} {...props} />;
}

export function Select({ className, children, ...props }: ComponentProps<"select">) {
  return (
    <div className="relative">
      <select className={cn(control, "h-12 appearance-none pr-10", className)} {...props}>
        {children}
      </select>
      <svg
        className="pointer-events-none absolute right-4 top-1/2 size-4 -translate-y-1/2 text-dim"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        aria-hidden
      >
        <path d="m6 9 6 6 6-6" />
      </svg>
    </div>
  );
}

export function Field({
  label,
  htmlFor,
  hint,
  children,
  className,
}: {
  label: string;
  htmlFor?: string;
  hint?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={className}>
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {hint && <p className="mt-1.5 text-xs leading-relaxed text-dim">{hint}</p>}
    </div>
  );
}

/** Opções múltiplas em forma de "chips" usando checkboxes nativos (funciona em qualquer formulário). */
export function ChipGroup({
  name,
  options,
  defaultValue = [],
  type = "checkbox",
  className,
  size = "md",
  week = false,
}: {
  name: string;
  options: Array<{ value: string; label: string }>;
  defaultValue?: string[];
  type?: "checkbox" | "radio";
  className?: string;
  size?: "sm" | "md";
  /** Dias da semana: os sete em uma linha só, da mesma largura. */
  week?: boolean;
}) {
  return (
    <div className={cn(week ? "grid max-w-md grid-cols-7 gap-1.5" : "flex flex-wrap gap-2", className)}>
      {options.map((o) => (
        <label key={o.value} className="cursor-pointer">
          <input
            type={type}
            name={name}
            value={o.value}
            defaultChecked={defaultValue.includes(o.value)}
            className="peer sr-only"
          />
          <span
            className={cn(
              "items-center rounded-full border border-line bg-surface-2 font-medium text-muted transition-colors duration-150 hover:border-line-strong peer-checked:border-accent-line peer-checked:bg-accent-soft peer-checked:text-accent-bright peer-focus-visible:outline-2 peer-focus-visible:outline-accent",
              week ? "flex h-11 justify-center text-[13px]" : cn("inline-flex", size === "sm" ? "h-8 px-3 text-xs" : "h-10 px-4 text-sm"),
            )}
          >
            {o.label}
          </span>
        </label>
      ))}
    </div>
  );
}

/** Controle segmentado com rádios nativos. */
export function Segmented({
  name,
  options,
  defaultValue,
  className,
  ariaLabel,
}: {
  name: string;
  options: Array<{ value: string; label: string }>;
  defaultValue?: string;
  className?: string;
  ariaLabel?: string;
}) {
  return (
    <div role="radiogroup" aria-label={ariaLabel} className={cn("flex rounded-2xl border border-line bg-surface-2 p-1", options.length > 3 && "max-[374px]:grid max-[374px]:grid-cols-2", className)}>
      {options.map((o) => (
        <label key={o.value} className="flex-1 cursor-pointer">
          <input type="radio" name={name} value={o.value} defaultChecked={defaultValue === o.value} className="peer sr-only" />
          <span className="flex h-10 items-center justify-center rounded-xl px-2 text-center text-[13px] font-semibold text-muted transition-colors peer-checked:bg-surface-4 peer-checked:text-fg peer-focus-visible:outline-2 peer-focus-visible:outline-accent">
            {o.label}
          </span>
        </label>
      ))}
    </div>
  );
}

/** Escala 1–5 (energia, dor muscular, humor...). */
export function ScalePicker({
  name,
  defaultValue,
  labels,
}: {
  name: string;
  defaultValue?: number | null;
  labels: [string, string];
}) {
  return (
    <div>
      <div className="grid grid-cols-5 gap-2">
        {[1, 2, 3, 4, 5].map((n) => (
          <label key={n} className="cursor-pointer">
            <input type="radio" name={name} value={n} defaultChecked={defaultValue === n} className="peer sr-only" required />
            <span className="num flex h-12 items-center justify-center rounded-2xl border border-line bg-surface-2 text-xl font-bold text-muted transition-colors peer-checked:border-accent-line peer-checked:bg-accent-soft peer-checked:text-accent-bright peer-focus-visible:outline-2 peer-focus-visible:outline-accent">
              {n}
            </span>
          </label>
        ))}
      </div>
      <div className="mt-1.5 flex justify-between text-[11px] text-dim">
        <span>{labels[0]}</span>
        <span>{labels[1]}</span>
      </div>
    </div>
  );
}

export function Toggle({
  name,
  defaultChecked,
  label,
  description,
}: {
  name: string;
  defaultChecked?: boolean;
  label: string;
  description?: string;
}) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4 py-3">
      <span className="min-w-0">
        <span className="block text-[15px] font-medium text-fg">{label}</span>
        {description && <span className="mt-0.5 block text-xs leading-relaxed text-dim">{description}</span>}
      </span>
      <span className="relative inline-flex shrink-0">
        <input type="checkbox" name={name} defaultChecked={defaultChecked} className="peer sr-only" />
        <span className="h-7 w-12 rounded-full bg-surface-4 transition-colors duration-200 peer-checked:bg-accent peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent" />
        <span className="absolute left-0.5 top-0.5 size-6 rounded-full bg-white shadow transition-transform duration-200 peer-checked:translate-x-5" />
      </span>
    </label>
  );
}

/** Caixa de seleção com área de toque ampla (aceites, confirmações). */
export function Checkbox({
  name,
  label,
  required,
  defaultChecked,
  id,
}: {
  name: string;
  label: ReactNode;
  required?: boolean;
  defaultChecked?: boolean;
  id?: string;
}) {
  return (
    <label htmlFor={id} className="flex min-h-11 cursor-pointer items-start gap-3 py-1.5">
      <span className="relative mt-0.5 inline-flex shrink-0">
        <input
          id={id}
          type="checkbox"
          name={name}
          required={required}
          defaultChecked={defaultChecked}
          className="peer size-6 cursor-pointer appearance-none rounded-lg border border-line-strong bg-surface-2 transition-colors checked:border-accent checked:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        />
        <svg
          className="pointer-events-none absolute inset-0 m-auto size-4 text-white opacity-0 peer-checked:opacity-100"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
          aria-hidden
        >
          <path d="m5 12.5 4.5 4.5L19 7.5" />
        </svg>
      </span>
      <span className="text-sm leading-relaxed text-muted">{label}</span>
    </label>
  );
}
