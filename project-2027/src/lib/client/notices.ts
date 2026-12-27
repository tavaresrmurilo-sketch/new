"use client";

import { unstable_isUnrecognizedActionError } from "next/navigation";
import { toast } from "sonner";

/* -------------------- O app foi atualizado com a tela aberta -------------------- */

export const OUTDATED_TITLE = "O app foi atualizado";
export const OUTDATED_TEXT = "Esta tela é da versão anterior, e o que você tentou agora não foi feito. Recarregue a página (ou feche e abra o app) e tente de novo.";
/** Para lugares com uma frase só. */
export const OUTDATED_SENTENCE = `${OUTDATED_TITLE}. ${OUTDATED_TEXT}`;

/** O app instalado no celular não tem o botão de recarregar do navegador. */
export const reloadApp = () => window.location.reload();

/**
 * A tela ficou para trás: o servidor novo não conhece mais o que ela pediu (e não executou nada), ou falta um
 * arquivo que só seria baixado agora (leitor de código de barras, de PDF). Sem internet, o arquivo também falta.
 */
export function isOutdated(error: unknown): boolean {
  if (unstable_isUnrecognizedActionError(error)) return true;
  return error instanceof Error && error.name === "ChunkLoadError" && navigator.onLine !== false;
}

/** Aviso de falha. Se a causa for a tela antiga, diz isso e fica à vista, com o botão de recarregar. */
export function showFailure(error: unknown, message: string) {
  if (!isOutdated(error)) {
    toast.error(message);
    return;
  }
  toast.error(OUTDATED_TITLE, { id: "app-atualizado", description: OUTDATED_TEXT, duration: Infinity, action: { label: "Recarregar", onClick: reloadApp } });
}

/* ------------------------------- Confirmações ------------------------------- */

const KEY = "p27-confirmacao";
const FRESH_MS = 10_000;

/**
 * Guarda a confirmação por instantes. Quem salva numa tela da versão anterior vê a página se recarregar logo em
 * seguida, já na versão nova: a confirmação aparece ali, em vez de se perder. Chame assim que a resposta chegar:
 * nesse caso, a tela antiga não chega a mostrar mais nada.
 */
export function keepSuccess(message: string) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ message, at: Date.now(), page: performance.timeOrigin }));
    setTimeout(() => sessionStorage.removeItem(KEY), FRESH_MS);
  } catch {
    /* armazenamento indisponível (modo privado): a confirmação só não reaparece */
  }
}

export function showSuccess(message: string) {
  keepSuccess(message);
  toast.success(message);
}

/** Ao abrir a página: a confirmação que a troca de versão interrompeu. Quem recarrega por conta própria já a viu. */
export function resumeSuccess() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as { message?: unknown; at?: number; page?: number } | null;
    if (!saved || saved.page === performance.timeOrigin) return;
    sessionStorage.removeItem(KEY);
    const [opening] = performance.getEntriesByType("navigation") as PerformanceNavigationTiming[];
    if (typeof saved.message === "string" && opening?.type !== "reload" && Date.now() - (saved.at ?? 0) < FRESH_MS) toast.success(saved.message);
  } catch {
    /* sem armazenamento ou conteúdo inválido: nada a mostrar */
  }
}
