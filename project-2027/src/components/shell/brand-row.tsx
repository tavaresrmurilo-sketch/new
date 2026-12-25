import { cn } from "@/lib/cn";
import { DoubleEcg } from "./ecg";
import { LogoMark, Wordmark } from "./logo";

/** Alto das telas fora do app (entrar, cadastro, primeiros passos, verificações): a marca e o eletrocardiograma duplo. */
export function BrandRow({ id, className }: { id: string; className?: string }) {
  return (
    <div className={cn("flex items-center justify-between gap-3", className)}>
      <div className="flex items-center gap-2.5">
        <LogoMark id={`logo-${id}`} className="size-10" />
        <Wordmark className="text-[22px] max-[359px]:text-[19px]" />
      </div>
      <DoubleEcg id={`ecg-${id}`} className="-mr-1 max-[359px]:h-8 max-[359px]:w-[80px]" />
    </div>
  );
}
