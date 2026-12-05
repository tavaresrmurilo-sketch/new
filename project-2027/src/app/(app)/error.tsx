"use client";

import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="flex min-h-[50dvh] flex-col items-center justify-center text-center">
      <p className="label-caps">Algo deu errado</p>
      <h1 className="num mt-2 text-4xl font-bold uppercase">Não foi possível carregar</h1>
      <p className="mt-3 max-w-md text-sm leading-relaxed text-muted">
        Verifique sua conexão e tente novamente. Se o problema continuar, o código abaixo ajuda a identificar o erro.
      </p>
      {error.digest && <code className="mt-3 text-xs text-dim">{error.digest}</code>}
      <Button className="mt-6" onClick={reset}>
        <RotateCcw className="size-4" /> Tentar de novo
      </Button>
    </div>
  );
}
