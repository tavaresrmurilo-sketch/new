"use client";

import { ChevronDown } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";
import { cn } from "@/lib/cn";
import { Spinner } from "@/components/ui/spinner";

/** Seletor que grava a escolha na URL (?param=valor), mantendo os demais parâmetros. */
export function ParamSelect({
  param,
  value,
  options,
  label,
  className,
}: {
  param: string;
  value: string;
  options: Array<{ value: string; label: string }>;
  label: string;
  className?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [pending, startTransition] = useTransition();
  return (
    <div className={cn("relative", className)}>
      <select
        aria-label={label}
        value={value}
        onChange={(e) => {
          const next = new URLSearchParams(searchParams.toString());
          next.set(param, e.target.value);
          startTransition(() => router.replace(`${pathname}?${next.toString()}`, { scroll: false }));
        }}
        className="h-11 w-full appearance-none rounded-xl border border-line-strong bg-surface pl-4 pr-10 text-base font-medium text-fg focus:border-accent focus:outline-2 focus:-outline-offset-1 focus:outline-accent-line"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-dim">{pending ? <Spinner className="size-4" /> : <ChevronDown className="size-4" />}</span>
    </div>
  );
}
