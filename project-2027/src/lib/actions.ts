import "server-only";
import { revalidatePath } from "next/cache";
import type { z } from "zod";
import { firstIssue, withoutNul } from "@/lib/validation";

export type ActionResult<T = undefined> =
  | { ok: true; message?: string; data?: T }
  | { ok: false; error: string };

export const initialActionState: ActionResult = { ok: true };

export function fail(error: string): { ok: false; error: string } {
  return { ok: false, error };
}

export function done<T = undefined>(message?: string, data?: T): ActionResult<T> {
  return { ok: true, message, data };
}

/** Atualiza a tela atual e invalida as demais páginas já visitadas (dados mudaram). */
export function revalidateApp(): void {
  revalidatePath("/", "layout");
}

export function parse<S extends z.ZodType>(
  schema: S,
  input: unknown,
): { ok: true; data: z.output<S> } | { ok: false; error: string } {
  const result = schema.safeParse(withoutNul(input));
  return result.success ? { ok: true, data: result.data } : { ok: false, error: firstIssue(result.error) };
}
