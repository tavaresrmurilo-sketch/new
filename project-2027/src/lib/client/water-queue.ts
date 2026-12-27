"use client";

import { addWater } from "@/app/(app)/recuperacao/actions";
import { isOutdated } from "./notices";

/**
 * Registros de água guardados no aparelho até o servidor confirmar. Se a pessoa registra sem
 * internet e fecha o app, o registro continua aqui e é reenviado na próxima abertura (ou quando a
 * conexão volta). Cada registro tem um id próprio: o servidor ignora reenvios repetidos.
 */
const KEY = "p27-agua-pendente";
/** Só reenvia o que está pendente há mais de 20 s (o envio normal pode estar em andamento). */
const STALE_MS = 20_000;

/** `offline`: guardado sem conexão (nunca chegou a ser enviado); pode ser reenviado na hora. */
export type PendingWater = { id: string; ml: number; date: string; at: number; offline?: boolean };

const EVENT = "p27-agua-fila";

export type WaterResult = { ok: true; message?: string; queued?: boolean } | { ok: false; error: string };

const QUEUED_MESSAGE = "Sem conexão: registro guardado no aparelho. Ele será enviado quando a internet voltar.";
const OUTDATED_MESSAGE = "O app foi atualizado: registro guardado no aparelho. Ele será enviado quando você recarregar a página ou abrir o app de novo.";

function read(): PendingWater[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? "[]") as PendingWater[];
    return Array.isArray(list) ? list.filter((p) => p && typeof p.id === "string" && Number.isInteger(p.ml)) : [];
  } catch {
    return [];
  }
}

function write(list: PendingWater[]) {
  try {
    if (list.length === 0) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, JSON.stringify(list.slice(-50)));
  } catch {
    /* armazenamento indisponível (modo privado): segue sem fila */
  }
  window.dispatchEvent(new Event(EVENT));
}

/** Avisa quando a fila muda (nesta aba ou em outra). */
export function subscribeWaterQueue(onChange: () => void): () => void {
  window.addEventListener(EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

/** Água guardada offline (ainda não enviada) para a data, para somar ao total exibido. */
export function queuedOfflineMl(date = localDate()): number {
  return read()
    .filter((p) => p.offline && p.date === date)
    .reduce((sum, p) => sum + p.ml, 0);
}

const localDate = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const newId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`);

export function pendingWater(): PendingWater[] {
  return read();
}

/**
 * Registra água: guarda no aparelho, envia e só tira da fila quando o servidor responde.
 * Sem conexão, fica só na fila (sem travar a tela) e é enviado quando a internet voltar.
 */
export async function registerWater(ml: number): Promise<WaterResult> {
  const entry: PendingWater = { id: newId(), ml, date: localDate(), at: Date.now() };
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    write([...read(), { ...entry, offline: true }]);
    return { ok: true, queued: true, message: QUEUED_MESSAGE };
  }
  write([...read(), entry]);
  try {
    const result = await addWater(ml, entry.date, entry.id);
    // Respondeu (com sucesso ou recusa): não reenviar.
    write(read().filter((p) => p.id !== entry.id));
    return result.ok ? { ok: true, message: result.message } : { ok: false, error: result.error };
  } catch (error) {
    // A conexão caiu no meio do envio, ou a tela é da versão anterior: continua na fila para reenviar.
    write(read().map((p) => (p.id === entry.id ? { ...p, offline: true } : p)));
    return { ok: true, queued: true, message: isOutdated(error) ? OUTDATED_MESSAGE : QUEUED_MESSAGE };
  }
}

/** Reenvia o que ficou pendente (registros feitos offline). Devolve quantos foram confirmados. */
export async function flushWaterQueue(): Promise<number> {
  const stale = read().filter((p) => p.offline || Date.now() - p.at > STALE_MS);
  let sent = 0;
  for (const p of stale) {
    try {
      const result = await addWater(p.ml, p.date, p.id);
      write(read().filter((x) => x.id !== p.id));
      if (result.ok) sent++;
    } catch {
      break; // ainda sem conexão: tenta de novo depois
    }
  }
  return sent;
}
