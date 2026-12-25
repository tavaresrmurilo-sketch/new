import { cn } from "@/lib/cn";
import { DoubleEcg } from "./ecg";
import { BrandLockup } from "./logo";

/** Alto das telas fora do app (entrar, cadastro, primeiros passos, verificações): a marca e o eletrocardiograma duplo. */
export function BrandRow({ className }: { className?: string }) {
  return (
    <div className={cn("flex items-start justify-between", className)}>
      <BrandLockup />
      <DoubleEcg className="u-mt-8" />
    </div>
  );
}
