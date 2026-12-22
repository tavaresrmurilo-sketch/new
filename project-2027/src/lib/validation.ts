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

/**
 * Tira o caractere nulo dos textos recebidos: nenhum teclado o digita, e o Postgres recusa a gravação
 * inteira quando ele aparece (viraria um erro interno em vez de uma resposta comum).
 */
export function withoutNul(value: unknown, depth = 0): unknown {
  if (typeof value === "string") return value.includes("\0") ? value.replaceAll("\0", "") : value;
  // Nenhum formulário tem tantos níveis: o que passar disso é recusado pela validação, sem percorrer.
  if (value === null || typeof value !== "object" || depth > 10) return value;
  if (Array.isArray(value)) return value.map((item) => withoutNul(item, depth + 1));
  if (Object.getPrototypeOf(value) !== Object.prototype) return value;
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, withoutNul(item, depth + 1)]));
}

/** Corpo JSON de um pedido às APIs. null: não é JSON ou passa do tamanho que o app envia. */
export async function readJson(request: Request, maxLength = 20_000): Promise<unknown> {
  try {
    const text = await request.text();
    return text.length > maxLength ? null : withoutNul(JSON.parse(text));
  } catch {
    return null;
  }
}

/** Texto fixo escolhido por um valor do endereço ("?google=erro"): só vale o que está na lista. */
export function pick<T>(options: Record<string, T>, key: unknown): T | undefined {
  return typeof key === "string" && Object.hasOwn(options, key) ? options[key] : undefined;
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
