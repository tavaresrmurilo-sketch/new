"use client";

import { addWater } from "@/app/(app)/recuperacao/actions";

/**
 * Registros de água guardados no aparelho até o servidor confirmar. Se a pessoa registra sem
 * internet e fecha o app, o registro continua aqui e é reenviado na próxima abertura (ou quando a
 * conexão volta). Cada registro tem um id próprio: o servidor ignora reenvios repetidos.
 */
const KEY = "p27-agua-pendente";
/** Só reenvia o que está pendente há mais de 20 s (o envio normal pode estar em andamento). */
const STALE_MS = 20_000;

export type PendingWater = { id: string; ml: number; date: string; at: number };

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
}

const localDate = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const newId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`);

export function pendingWater(): PendingWater[] {
  return read();
}

/** Registra água: guarda no aparelho, envia e só tira da fila quando o servidor responde. */
export async function registerWater(ml: number): Promise<{ ok: true; message?: string } | { ok: false; error: string }> {
  const entry: PendingWater = { id: newId(), ml, date: localDate(), at: Date.now() };
  write([...read(), entry]);
  const result = await addWater(ml, entry.date, entry.id);
  // Respondeu (com sucesso ou recusa): não reenviar.
  write(read().filter((p) => p.id !== entry.id));
  return result.ok ? { ok: true, message: result.message } : { ok: false, error: result.error };
}

/** Reenvia o que ficou pendente (registros feitos offline). Devolve quantos foram confirmados. */
export async function flushWaterQueue(): Promise<number> {
  const stale = read().filter((p) => Date.now() - p.at > STALE_MS);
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
