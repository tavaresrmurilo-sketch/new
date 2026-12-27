"use client";

import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { isOutdated, OUTDATED_TEXT, OUTDATED_TITLE, reloadApp } from "@/lib/client/notices";
import { DAILY_LIMIT_DIGEST } from "@/lib/limits";

/** `retry` pede a tela de novo ao servidor; `reset`, que só limpa o erro, mostraria a mesma falha outra vez. */
export default function AppError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  const dailyLimit = error.digest === DAILY_LIMIT_DIGEST;
  const outdated = isOutdated(error);
  return (
    <div className="flex min-h-[50dvh] flex-col items-center justify-center text-center">
      <p className="eyebrow">{outdated ? "Nova versão" : "Algo deu errado"}</p>
      <h1 className="title mt-2 text-[32px]">{dailyLimit ? "Muitas alterações hoje" : outdated ? OUTDATED_TITLE : "Não foi possível carregar"}</h1>
      <p className="mt-3 max-w-md text-sm leading-relaxed text-muted">
        {dailyLimit
          ? "Por segurança, cada conta tem um limite de alterações por dia. O que já estava salvo continua salvo; tente de novo mais tarde."
          : outdated
            ? OUTDATED_TEXT
            : "Verifique sua conexão e tente novamente. Se o problema continuar, o código abaixo ajuda a identificar o erro."}
      </p>
      {error.digest && !dailyLimit && <code className="mt-3 text-xs text-dim">{error.digest}</code>}
      <Button className="mt-6" onClick={outdated ? reloadApp : retry}>
        <RotateCcw className="size-4" /> {outdated ? "Recarregar" : "Tentar de novo"}
      </Button>
    </div>
  );
}
