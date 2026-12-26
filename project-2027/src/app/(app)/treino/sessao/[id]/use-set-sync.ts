"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { acceptable, entryFrom, entryFromPayload, secondsText, timingOf, type Entry, type LoggerExercise, type Payload, type Unit } from "./set-values";

const pendingKey = (sessionId: string) => `p27-treino-pendente:${sessionId}`;

function readPending(sessionId: string): Record<string, Payload> {
  try {
    const raw = window.localStorage.getItem(pendingKey(sessionId));
    const parsed = raw ? (JSON.parse(raw) as Record<string, Payload>) : {};
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writePending(sessionId: string, pending: Record<string, Payload>) {
  try {
    if (Object.keys(pending).length === 0) window.localStorage.removeItem(pendingKey(sessionId));
    else window.localStorage.setItem(pendingKey(sessionId), JSON.stringify(pending));
  } catch {
    /* armazenamento indisponível: o envio segue pela rede */
  }
}

const HELD = "As séries continuam guardadas neste aparelho.";

type Sent = { state: "salvo" } | { state: "encerrado" } | { state: "recusado"; problem: string };

/**
 * Envia as séries para /api/treino/series. É um pedido só, pequeno, sem recarregar a tela: marcar
 * uma série continua rápido com o sinal fraco da academia. Rejeita quando não há conexão.
 */
async function sendSets(sessionId: string, batch: Payload[]): Promise<Sent> {
  const response = await fetch("/api/treino/series", {
    method: "POST",
    // O navegador conclui o envio mesmo que a página suma (trocar de app, bloquear a tela).
    keepalive: true,
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ sessionId, sets: batch.map((p) => ({ ...p, reps: p.reps || null, loadKg: p.loadKg || null, durationSec: p.durationSec || null })) }),
    signal: typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(20_000) : undefined,
  });
  if (response.ok) return { state: "salvo" };
  // Treino já concluído ou descartado (em outro aparelho, por exemplo): não há onde gravar.
  if (response.status === 409) return { state: "encerrado" };
  if (response.status === 401) return { state: "recusado", problem: `Sua sessão expirou: entre de novo na conta. ${HELD}` };
  const body = (await response.json().catch(() => null)) as { error?: string } | null;
  return { state: "recusado", problem: `${body?.error ?? "O servidor não conseguiu salvar agora."} ${HELD}` };
}

export type SyncState = "salvo" | "salvando" | "pendente";

/**
 * Séries do treino ao vivo: o que está na tela muda na hora, fica guardado no aparelho e vai para o
 * servidor em seguida (de novo, enquanto não houver confirmação).
 */
export function useSetSync(sessionId: string, exercises: LoggerExercise[]) {
  const router = useRouter();
  const units = useMemo(() => Object.fromEntries(exercises.flatMap((e) => e.sets.map((s) => [s.id, timingOf(e).unit]))) as Record<string, Unit>, [exercises]);
  const serverEntries = useMemo(
    () => Object.fromEntries(exercises.flatMap((e) => e.sets.map((s) => [s.id, entryFrom(s, timingOf(e).unit)]))) as Record<string, Entry>,
    [exercises],
  );
  const [entries, setEntries] = useState<Record<string, Entry>>(serverEntries);
  // Séries mexidas nesta tela: valem como estão aqui, mesmo que chegue uma cópia mais antiga do servidor.
  const [mine, setMine] = useState<ReadonlySet<string>>(() => new Set());
  const [syncedEntries, setSyncedEntries] = useState(serverEntries);
  if (serverEntries !== syncedEntries) {
    setSyncedEntries(serverEntries);
    setEntries((local) => Object.fromEntries(Object.entries(serverEntries).map(([id, entry]) => [id, mine.has(id) && local[id] ? local[id] : entry])));
  }
  const pendingRef = useRef<Record<string, Payload>>({});
  const inFlight = useRef<Promise<void> | null>(null);
  const flushAgain = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Algo foi salvo sem recarregar as telas: elas são atualizadas ao sair do treino. */
  const savedHere = useRef(false);
  const [syncState, setSyncState] = useState<SyncState>("salvo");
  const [problem, setProblem] = useState<string | null>(null);

  const flush = useCallback((): Promise<void> => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (inFlight.current) {
      // Já há um envio em curso: ao terminar, ele envia de novo o que mudou nesse meio tempo.
      flushAgain.current = true;
      return inFlight.current;
    }
    const run = (async () => {
      do {
        flushAgain.current = false;
        const batch = Object.values(pendingRef.current).filter(acceptable);
        if (batch.length === 0) break;
        setSyncState("salvando");
        try {
          const sent = await sendSets(sessionId, batch);
          if (sent.state === "recusado") {
            setProblem(sent.problem);
            setSyncState("pendente");
            break;
          }
          // Só sai da fila o que não mudou durante o envio.
          for (const p of batch) if (pendingRef.current[p.id] === p) delete pendingRef.current[p.id];
          savedHere.current = true;
          setProblem(null);
          setSyncState(Object.keys(pendingRef.current).length > 0 ? "pendente" : "salvo");
          if (sent.state === "encerrado") router.refresh();
        } catch {
          // Sem conexão: fica no aparelho e é reenviado quando a internet voltar.
          setSyncState("pendente");
          break;
        }
      } while (flushAgain.current);
    })().finally(() => {
      inFlight.current = null;
      writePending(sessionId, pendingRef.current);
    });
    inFlight.current = run;
    return run;
  }, [router, sessionId]);

  /** Muda as séries na tela e na fila de salvamento. Digitação espera uma pausa curta. */
  const change = useCallback(
    (items: Array<{ id: string; entry: Entry }>, immediate: boolean) => {
      setEntries((prev) => ({ ...prev, ...Object.fromEntries(items.map((i) => [i.id, i.entry])) }));
      setMine((prev) => new Set([...prev, ...items.map((i) => i.id)]));
      for (const { id, entry } of items) {
        pendingRef.current[id] = { id, reps: entry.values.reps, loadKg: entry.values.loadKg, durationSec: secondsText(entry.values.duration, units[id] ?? "s"), completed: entry.completed };
      }
      writePending(sessionId, pendingRef.current);
      setSyncState("pendente");
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => void flush(), immediate ? 0 : 800);
    },
    [flush, sessionId, units],
  );

  /**
   * Ação do servidor que muda o treino (adicionar série, trocar, concluir): antes, envia o que falta;
   * depois, as telas já vêm atualizadas por ela. Se alguma série não puder ser salva, a ação não
   * acontece, para nada do que foi marcado ficar de fora. `reset`: séries que passam a seguir o
   * servidor. `anyway`: não depende das séries (descartar o treino).
   */
  const viaServer = useCallback(
    async <R extends { ok: boolean } | void>(action: () => Promise<R>, { reset = [], anyway = false }: { reset?: readonly string[]; anyway?: boolean } = {}): Promise<R | { ok: false; error: string }> => {
      await flush();
      const waiting = Object.values(pendingRef.current);
      if (!anyway && waiting.some((p) => !acceptable(p))) return { ok: false, error: "Há um valor em vermelho numa das séries. Corrija e tente de novo." };
      if (!anyway && waiting.length > 0) return { ok: false, error: "Ainda não deu para salvar todas as séries. Elas estão guardadas neste aparelho: verifique a conexão e tente de novo." };
      if (reset.length > 0) setMine((prev) => new Set([...prev].filter((id) => !reset.includes(id))));
      const before = savedHere.current;
      savedHere.current = false;
      let done = false;
      try {
        const result = await action();
        done = !result || result.ok;
        return result;
      } catch (error) {
        // Concluir e descartar levam a outra tela, já atualizada: o redirecionamento chega como erro.
        done = String((error as { digest?: unknown } | null)?.digest ?? "").startsWith("NEXT_REDIRECT");
        throw error;
      } finally {
        if (!done) savedHere.current ||= before;
      }
    },
    [flush],
  );

  // Ao abrir: reenvia o que ficou só no aparelho (app fechado sem conexão, por exemplo).
  useEffect(() => {
    const saved = readPending(sessionId);
    const ids = Object.keys(saved).filter((id) => id in serverEntries);
    if (ids.length === 0) {
      writePending(sessionId, {});
      return;
    }
    for (const id of ids) pendingRef.current[id] = saved[id]!;
    const items = ids.map((id) => ({ id, entry: entryFromPayload(saved[id]!, units[id] ?? "s") }));
    const t = setTimeout(() => change(items, true), 0);
    return () => clearTimeout(t);
    // Só ao montar a tela deste treino.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);

  // Ao fechar o app, trocar de aba ou bloquear a tela: envia o que faltar mesmo com a página sumindo.
  useEffect(() => {
    const sendNow = () => {
      writePending(sessionId, pendingRef.current);
      const batch = Object.values(pendingRef.current).filter(acceptable);
      if (batch.length > 0) sendSets(sessionId, batch).catch(() => {});
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") sendNow();
      else void flush();
    };
    const onOnline = () => void flush();
    window.addEventListener("pagehide", sendNow);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("online", onOnline);
    const retry = setInterval(() => {
      if (Object.keys(pendingRef.current).length > 0 && !inFlight.current) void flush();
    }, 10_000);
    return () => {
      window.removeEventListener("pagehide", sendNow);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("online", onOnline);
      clearInterval(retry);
    };
  }, [flush, sessionId]);

  // Ao sair do treino para outra tela do app: o que falta é enviado e as telas guardadas no
  // aparelho (Hoje, Treino e esta) são buscadas de novo, já com o que foi marcado aqui.
  useEffect(
    () => () => {
      if (!savedHere.current && Object.keys(pendingRef.current).length === 0) return;
      void flush().finally(() => router.refresh());
    },
    [flush, router],
  );

  return { entries, units, change, flush, viaServer, syncState, problem };
}
