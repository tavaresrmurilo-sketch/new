import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { databaseStorageBytes } from "@/lib/env";

/** Espaço que o banco ocupa, em bytes. */
export async function databaseBytes(): Promise<number> {
  const { rows } = await db.execute<{ bytes: string }>(sql`select pg_database_size(current_database())::text as bytes`);
  return Number(rows[0]?.bytes ?? 0);
}

/** A partir desta parte do espaço do plano, o painel avisa e a limpeza diária guarda menos histórico de lembretes. */
export const SPACE_WARNING = 0.8;

export async function spaceIsTight(): Promise<boolean> {
  return (await databaseBytes()) >= databaseStorageBytes() * SPACE_WARNING;
}
