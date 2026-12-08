import { z } from "zod";
import { isValidDate, isValidTime } from "@/lib/dates";

/** Esquemas reutilizáveis (Zod 4) com mensagens em português. */

// Mensagens padrão do Zod também em português (para qualquer validação sem mensagem própria).
z.config(z.locales.pt());

export const zTime = z.string().trim().refine(isValidTime, { error: "Horário inválido (use HH:MM)." });
export const zDate = z.string().trim().refine(isValidDate, { error: "Data inválida." });
export const zOptionalTime = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : v))
  .refine((v) => v === null || isValidTime(v), { error: "Horário inválido (use HH:MM)." })
  .nullable()
  .optional()
  .transform((v) => v ?? null);
export const zOptionalDate = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : v))
  .refine((v) => v === null || isValidDate(v), { error: "Data inválida." })
  .nullable()
  .optional()
  .transform((v) => v ?? null);
export const zOptionalText = (max = 2000) =>
  z
    .string()
    .trim()
    .max(max, { error: `Máximo de ${max} caracteres.` })
    .optional()
    .nullable()
    .transform((v) => (v ? v : null));
export const zRequiredText = (label: string, max = 200) =>
  z
    .string({ error: `Informe ${label}.` })
    .trim()
    .min(1, { error: `Informe ${label}.` })
    .max(max, { error: `Máximo de ${max} caracteres.` });

export const zEmail = z
  .string({ error: "Informe o e-mail." })
  .trim()
  .toLowerCase()
  .pipe(z.email({ error: "E-mail inválido." }))
  .refine((v) => v.length <= 254, { error: "E-mail muito longo." });

export const zUuid = z.uuid({ error: "Identificador inválido." });

export const zIntIn = (min: number, max: number, label = "valor") =>
  z.coerce
    .number({ error: `Informe ${label}.` })
    .int({ error: `${label} precisa ser um número inteiro.` })
    .min(min, { error: `${label} mínimo: ${min}.` })
    .max(max, { error: `${label} máximo: ${max}.` });

export const zOptionalNumber = (min: number, max: number) =>
  z
    .union([z.string(), z.number(), z.null()])
    // .optional() fora da união: campo ausente no formulário (ex.: escala não marcada) vira null.
    .optional()
    .transform((v, ctx) => {
      if (v === null || v === undefined || v === "") return null;
      const n = typeof v === "number" ? v : Number(String(v).replace(",", "."));
      if (!Number.isFinite(n) || n < min || n > max) {
        ctx.addIssue({ code: "custom", message: `Use um número entre ${min} e ${max}.` });
        return z.NEVER;
      }
      return n;
    });

export const zWeekdays = z
  .array(z.coerce.number().int().min(0).max(6))
  .max(7)
  .transform((days) => [...new Set(days)].sort((a, b) => a - b));

/** Lista separada por vírgulas ou quebras de linha → array limpo. */
export function splitList(value: string | null | undefined, max = 40): string[] {
  if (!value) return [];
  return [
    ...new Set(
      value
        .split(/[,\n;]/)
        .map((s) => s.trim())
        .filter(Boolean)
        .map((s) => s.slice(0, 60)),
    ),
  ].slice(0, max);
}

export function firstIssue(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Dados inválidos.";
}

/** Converte FormData em objeto; campos repetidos (checkbox múltiplo) viram arrays. */
export function formToObject(formData: FormData, arrayFields: string[] = []): Record<string, unknown> {
  const obj: Record<string, unknown> = {};
  for (const key of new Set(formData.keys())) {
    if (key.startsWith("$ACTION")) continue;
    const values = formData.getAll(key).map((v) => (typeof v === "string" ? v : ""));
    obj[key] = arrayFields.includes(key) ? values.filter((v) => v !== "") : values[values.length - 1];
  }
  for (const key of arrayFields) if (!(key in obj)) obj[key] = [];
  return obj;
}

export function checkbox(formData: FormData, name: string): boolean {
  const v = formData.get(name);
  return v === "on" || v === "true" || v === "1";
}

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && zUuid.safeParse(value).success;
}
