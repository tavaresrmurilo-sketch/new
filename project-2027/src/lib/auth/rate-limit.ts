import "server-only";
import { createHmac } from "node:crypto";
import { isIP } from "node:net";
import { and, eq, gte, inArray, lt, sql } from "drizzle-orm";
import { headers } from "next/headers";
import { db, type Db } from "@/lib/db";
import { authAttempts } from "@/lib/db/schema";
import { appSecret } from "@/lib/env";

/**
 * Limites guardados no banco (funcionam em ambiente serverless, onde cada pedido pode cair num
 * servidor diferente).
 *
 * A contagem vem ANTES da ação: a tentativa é registrada, com uma trava por chave, e só então a
 * senha, o código ou o envio acontecem. Consultar primeiro e registrar depois deixaria passar uma
 * rajada de pedidos simultâneos, todos vendo o contador ainda zerado.
 */

export type Limit = { key: string; limit: number; minutes: number };
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000);

/** Já chegou a algum dos limites? `success` escolhe o que conta: erros (false) ou usos (true). */
export async function overLimit(executor: Pick<Db, "select"> | Tx, limits: readonly Limit[], success: boolean): Promise<boolean> {
  const counts = Object.fromEntries(
    limits.map((l, i) => [`n${i}`, sql<number>`count(*) filter (where ${authAttempts.key} = ${l.key} and ${authAttempts.createdAt} >= ${minutesAgo(l.minutes)})::int`]),
  );
  const [row] = await executor
    .select(counts)
    .from(authAttempts)
    .where(
      and(
        inArray(authAttempts.key, limits.map((l) => l.key)),
        eq(authAttempts.success, success),
        gte(authAttempts.createdAt, minutesAgo(Math.max(...limits.map((l) => l.minutes)))),
      ),
    );
  return limits.some((l, i) => Number((row as Record<string, number> | undefined)?.[`n${i}`] ?? 0) >= l.limit);
}

export async function countUse(tx: Tx, keys: readonly string[], success: boolean): Promise<number[]> {
  const rows = await tx.insert(authAttempts).values(keys.map((key) => ({ key, success }))).returning({ id: authAttempts.id });
  return rows.map((r) => r.id);
}

/** Um pedido de cada vez por chave (as travas saem sozinhas no fim da transação). */
export function oneAtATime<T>(keys: readonly string[], run: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    // Sempre na mesma ordem: dois pedidos com as mesmas chaves nunca ficam esperando um pelo outro.
    for (const key of [...new Set(keys)].sort()) await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${key}, 2027))`);
    return run(tx);
  });
}

async function reserve(limits: readonly Limit[], success: boolean): Promise<number[] | null> {
  // Limite já atingido: recusa sem disputar a trava (é o caso comum num ataque).
  if (await overLimit(db, limits, success)) return null;
  const keys = [...new Set(limits.map((l) => l.key))];
  return oneAtATime(keys, async (tx) => ((await overLimit(tx, limits, success)) ? null : countUse(tx, keys, success)));
}

export type Attempt = {
  /** Deu certo: deixa de contar como erro. */
  succeeded(): Promise<void>;
  /** Não chegou a ser conferida (ex.: o código já tinha vencido): sai da contagem. */
  cancel(): Promise<void>;
};

/**
 * Começa uma tentativa de adivinhar algo (senha, código, token): já conta como erro até
 * `succeeded()`. Devolve null quando o limite de erros foi atingido, e então nada deve ser conferido.
 */
export async function startAttempt(limits: readonly Limit[]): Promise<Attempt | null> {
  const ids = await reserve(limits, false);
  if (!ids) return null;
  return {
    succeeded: async () => void (await db.update(authAttempts).set({ success: true }).where(inArray(authAttempts.id, ids))),
    cancel: async () => void (await db.delete(authAttempts).where(inArray(authAttempts.id, ids))),
  };
}

/** Usa uma das vagas de uma ação limitada (e-mails, consultas, testes). false = limite atingido. */
export async function takeSlot(key: string, limit: number, minutes: number): Promise<boolean> {
  return (await reserve([{ key, limit, minutes }], true)) !== null;
}

/** Registros com mais de 2 dias não entram em nenhum limite. */
export async function purgeAttempts(now = new Date()): Promise<void> {
  await db.delete(authAttempts).where(lt(authAttempts.createdAt, new Date(now.getTime() - 2 * 86_400_000)));
}

/* ------------------------------- Identificadores ------------------------------ */

/**
 * Identificador do cliente para os limites de tentativas. O IP nunca é gravado: guardamos só um
 * HMAC dele (com o segredo do app), suficiente para contar tentativas e impossível de reverter.
 * Na Vercel, a própria plataforma escreve o x-forwarded-for: quem faz o pedido não consegue forjar.
 */
export async function clientIp(): Promise<string> {
  const h = await headers();
  const forwarded = h.get("x-forwarded-for");
  const raw = forwarded ? forwarded.split(",")[0]!.trim() : (h.get("x-real-ip") ?? "local");
  return anonymizeIp(raw);
}

/**
 * A rede de um endereço. Uma conexão comum recebe um bloco IPv6 /64 inteiro, então trocar de
 * endereço dentro dele não custa nada: os limites valem para o bloco. IPv4 fica como está.
 */
export function networkOf(ip: string): string {
  const value = ip.trim().toLowerCase().replace(/^\[|\]$/g, "").split("%")[0]!;
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(value);
  if (mapped) return mapped[1]!;
  if (isIP(value) !== 6) return value;
  const [head = "", tail] = value.split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const groups = tail === undefined ? left : [...left, ...Array.from({ length: Math.max(0, 8 - left.length - right.length) }, () => "0"), ...right];
  return `${groups.slice(0, 4).map((g) => parseInt(g, 16).toString(16)).join(":")}::/64`;
}

export function anonymizeIp(ip: string): string {
  return anonymize(`ip:${networkOf(ip)}`);
}

/** HMAC curto e irreversível de um valor pessoal (IP, e-mail) usado só como chave de limite. */
export function anonymize(value: string): string {
  return createHmac("sha256", appSecret()).update(value).digest("base64url").slice(0, 22);
}
