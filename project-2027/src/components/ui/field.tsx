import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";

const control =
  "w-full rounded-xl border border-line-strong bg-surface px-3.5 text-base text-fg placeholder:text-dim transition-colors duration-150 hover:border-accent-line focus:border-accent focus:outline-2 focus:-outline-offset-1 focus:outline-accent-line disabled:opacity-50";

export function Label({ className, ...props }: ComponentProps<"label">) {
  return <label className={cn("num mb-1.5 block text-base font-bold text-fg", className)} {...props} />;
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
              "num items-center rounded-xl border border-line-strong bg-surface text-fg transition-colors duration-150 hover:bg-surface-2 peer-checked:border-accent-line peer-checked:bg-accent-soft peer-checked:font-bold peer-checked:text-accent-bright peer-focus-visible:outline-2 peer-focus-visible:outline-accent",
              week ? "flex h-11 justify-center text-[15px]" : cn("inline-flex", size === "sm" ? "h-9 px-3 text-[15px]" : "h-10 px-3.5 text-base"),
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
    <div role="radiogroup" aria-label={ariaLabel} className={cn("flex gap-1 rounded-card border border-line-strong bg-surface p-1", options.length > 3 && "max-[374px]:grid max-[374px]:grid-cols-2", className)}>
      {options.map((o) => (
        <label key={o.value} className="flex-1 cursor-pointer">
          <input type="radio" name={name} value={o.value} defaultChecked={defaultValue === o.value} className="peer sr-only" />
          <span className="num flex h-10 items-center justify-center rounded-lg border border-transparent px-1.5 text-center text-base leading-tight text-fg transition-colors peer-checked:border-accent-line peer-checked:bg-accent-soft peer-checked:font-bold peer-checked:text-accent-bright peer-focus-visible:outline-2 peer-focus-visible:outline-accent">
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
            <span className="num flex h-12 items-center justify-center rounded-xl border border-line-strong bg-surface text-xl font-bold text-fg transition-colors peer-checked:border-accent-line peer-checked:bg-accent-soft peer-checked:text-accent-bright peer-focus-visible:outline-2 peer-focus-visible:outline-accent">
              {n}
            </span>
          </label>
        ))}
      </div>
      <div className="mt-1.5 flex justify-between text-[13px] text-dim">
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
        <span className="num block text-[17px] font-bold leading-snug text-fg">{label}</span>
        {description && <span className="mt-0.5 block text-sm leading-snug text-dim">{description}</span>}
      </span>
      <span className="relative inline-flex shrink-0">
        <input type="checkbox" name={name} defaultChecked={defaultChecked} className="peer sr-only" />
        <span aria-hidden className="switch-track peer-checked:switch-on peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent" />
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
      <span className="mt-0.5 inline-flex shrink-0">
        <input
          id={id}
          type="checkbox"
          name={name}
          required={required}
          defaultChecked={defaultChecked}
          className="tick"
        />
      </span>
      <span className="text-[15px] leading-relaxed text-fg">{label}</span>
    </label>
  );
}
