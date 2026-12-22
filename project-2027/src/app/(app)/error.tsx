"use client";

import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DAILY_LIMIT_DIGEST } from "@/lib/limits";

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const dailyLimit = error.digest === DAILY_LIMIT_DIGEST;
  return (
    <div className="flex min-h-[50dvh] flex-col items-center justify-center text-center">
      <p className="label-caps">Algo deu errado</p>
      <h1 className="num mt-2 text-4xl font-bold uppercase">{dailyLimit ? "Muitas alterações hoje" : "Não foi possível carregar"}</h1>
      <p className="mt-3 max-w-md text-sm leading-relaxed text-muted">
        {dailyLimit
          ? "Por segurança, cada conta tem um limite de alterações por dia. O que já estava salvo continua salvo; tente de novo mais tarde."
          : "Verifique sua conexão e tente novamente. Se o problema continuar, o código abaixo ajuda a identificar o erro."}
      </p>
      {error.digest && !dailyLimit && <code className="mt-3 text-xs text-dim">{error.digest}</code>}
      <Button className="mt-6" onClick={reset}>
        <RotateCcw className="size-4" /> Tentar de novo
      </Button>
    </div>
  );
}
