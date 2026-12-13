"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";

/** Utilitários de cronômetro compartilhados (sessão de treino e mobilidade guiada). */

export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = String(m).padStart(h > 0 ? 2 : 1, "0");
  return h > 0 ? `${h}:${mm}:${String(sec).padStart(2, "0")}` : `${mm}:${String(sec).padStart(2, "0")}`;
}

export function playBeep(ctx: AudioContext) {
  const start = ctx.currentTime + 0.02;
  [0, 0.24, 0.48].forEach((offset, i) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = i === 2 ? 1320 : 880;
    gain.gain.setValueAtTime(0.0001, start + offset);
    gain.gain.exponentialRampToValueAtTime(0.4, start + offset + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + offset + 0.2);
    osc.connect(gain).connect(ctx.destination);
    osc.start(start + offset);
    osc.stop(start + offset + 0.22);
  });
}

/** Toque curto (contagem regressiva dos últimos segundos do descanso). */
export function playTick(ctx: AudioContext, high = false) {
  const start = ctx.currentTime + 0.01;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "sine";
  osc.frequency.value = high ? 1320 : 660;
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(0.25, start + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.09);
  osc.connect(gain).connect(ctx.destination);
  osc.start(start);
  osc.stop(start + 0.1);
}

/** Vibração curta quando o aparelho permite (Android; o Safari do iPhone não oferece). */
export function haptic(pattern: number | number[]) {
  try {
    if (typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate(pattern);
  } catch {
    /* sem vibração */
  }
}

const offsets = new Map<number, number>();

/**
 * Hora atual corrigida pelo relógio do servidor: se o celular estiver com a hora errada, o
 * cronômetro continua certo. A diferença é medida uma vez por página.
 */
export function useServerNow(serverNow: number, intervalMs = 1000, enabled = true): number {
  const subscribe = useCallback(
    (callback: () => void) => {
      if (!enabled) return () => {};
      const timer = setInterval(callback, intervalMs);
      // Ao voltar do bloqueio ou de outro app, atualiza na hora (sem esperar o próximo tique).
      const onVisible = () => document.visibilityState === "visible" && callback();
      document.addEventListener("visibilitychange", onVisible);
      return () => {
        clearInterval(timer);
        document.removeEventListener("visibilitychange", onVisible);
      };
    },
    [intervalMs, enabled],
  );
  const getSnapshot = () => {
    if (!offsets.has(serverNow)) {
      const diff = serverNow - Date.now();
      offsets.set(serverNow, Math.abs(diff) > 5_000 ? diff : 0);
    }
    return Math.floor((Date.now() + offsets.get(serverNow)!) / intervalMs) * intervalMs;
  };
  return useSyncExternalStore(subscribe, getSnapshot, () => serverNow);
}

export function useWakeLock(enabled: boolean) {
  useEffect(() => {
    if (!enabled || typeof navigator === "undefined" || !("wakeLock" in navigator)) return;
    let sentinel: WakeLockSentinel | null = null;
    let cancelled = false;
    const request = async () => {
      try {
        const lock = await navigator.wakeLock.request("screen");
        if (cancelled) lock.release().catch(() => {});
        else sentinel = lock;
      } catch {
        /* o navegador pode negar (bateria fraca, aba em segundo plano) */
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") request();
    };
    request();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisibility);
      sentinel?.release().catch(() => {});
    };
  }, [enabled]);
}

/* ------------------------- Valores guardados no aparelho ------------------------ */

const memory = new Map<string, string | null>();
const listeners = new Set<() => void>();

function subscribeStorage(callback: () => void) {
  listeners.add(callback);
  window.addEventListener("storage", callback);
  return () => {
    listeners.delete(callback);
    window.removeEventListener("storage", callback);
  };
}

function readStorage(key: string): string | null {
  if (memory.has(key)) return memory.get(key) ?? null;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
    memory.delete(key);
  } catch {
    // Sem armazenamento (modo privado restrito): mantém só enquanto a página estiver aberta.
    memory.set(key, value);
  }
  listeners.forEach((l) => l());
}

/** Texto guardado no localStorage, sincronizado entre componentes e abas. No servidor é null. */
export function useStoredString(key: string): [string | null, (value: string | null) => void] {
  const value = useSyncExternalStore(subscribeStorage, () => readStorage(key), () => null);
  const set = useCallback((next: string | null) => writeStorage(key, next), [key]);
  return [value, set];
}

/** Preferência booleana guardada no aparelho. */
export function usePreference(key: string, fallback: boolean): [boolean, (value: boolean) => void] {
  const [raw, setRaw] = useStoredString(key);
  const value = raw === null ? fallback : raw === "1";
  const update = useCallback((next: boolean) => setRaw(next ? "1" : "0"), [setRaw]);
  return [value, update];
}

/* ------------------------------------ Relógio ------------------------------------ */

/**
 * Hora atual que avança a cada `intervalMs`. No servidor (e na hidratação) usa `serverNow`,
 * evitando diferença entre o HTML do servidor e o do aparelho.
 */
export function useNow(serverNow: number, intervalMs = 1000, enabled = true): number {
  const subscribe = useCallback(
    (callback: () => void) => {
      if (!enabled) return () => {};
      const timer = setInterval(callback, intervalMs);
      return () => clearInterval(timer);
    },
    [intervalMs, enabled],
  );
  return useSyncExternalStore(subscribe, () => Math.floor(Date.now() / intervalMs) * intervalMs, () => serverNow);
}

const noSubscribe = () => () => {};

/** Se o navegador permite manter a tela ligada (Screen Wake Lock). */
export function useWakeLockSupported(): boolean {
  return useSyncExternalStore(noSubscribe, () => "wakeLock" in navigator, () => false);
}
