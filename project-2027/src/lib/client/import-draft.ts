import { useCallback, useEffect, useMemo } from "react";
import type { ImportState } from "@/app/(app)/treino/importar/sheet-importer";
import { useNow, useStoredString } from "./timer";

/**
 * Importação em revisão, guardada só no aparelho e sem as fotos: se o celular fechar o app no meio, a
 * pessoa continua de onde parou. Vale por três dias, é de uma conta só e some ao sair dela.
 */
const PREFIX = "p27-importacao:";
const VERSION = 1;
const KEEP_MS = 3 * 86_400_000;

type Kept = { v: number; at: number; state: ImportState };

export function parseImportDraft(raw: string | null, now: number): Kept | null {
  if (!raw) return null;
  try {
    const kept = JSON.parse(raw) as Partial<Kept>;
    const usable = kept.v === VERSION && typeof kept.at === "number" && now - kept.at < KEEP_MS && Array.isArray(kept.state?.sheets) && kept.state.sheets.length > 0;
    return usable ? (kept as Kept) : null;
  } catch {
    return null;
  }
}

/** Guarda o que está em revisão e devolve o que ficou de uma visita anterior. */
export function useImportDraft(userId: string, state: ImportState | null) {
  const [raw, setRaw] = useStoredString(PREFIX + userId);
  const now = useNow(0, 3_600_000, false);
  const saved = useMemo(() => parseImportDraft(raw, now), [raw, now]);
  useEffect(() => {
    if (!state) return;
    // Espera a pessoa parar de digitar.
    const timer = setTimeout(() => setRaw(JSON.stringify({ v: VERSION, at: Date.now(), state } satisfies Kept)), 500);
    return () => clearTimeout(timer);
  }, [state, setRaw]);
  const forget = useCallback(() => setRaw(null), [setRaw]);
  return { saved, forget };
}

export function clearImportDraft(userId?: string): void {
  try {
    const keys = userId ? [PREFIX + userId] : Object.keys(localStorage).filter((k) => k.startsWith(PREFIX));
    for (const key of keys) localStorage.removeItem(key);
  } catch {
    /* armazenamento indisponível (modo privado) */
  }
}
