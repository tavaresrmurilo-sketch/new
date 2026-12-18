import { ADULT_AGE, ageGroupOf, defaultHydrationGoal } from "@/lib/profile-options";

/** Regras puras do cadastro (testadas sem banco): nome inicial, peso e altura, meta de água. */

/* ------------------------------- Nome e corpo ------------------------------- */

/** Nome inicial a partir do e-mail ("ana.souza@…" → "Ana"); pode ser trocado em Ajustes. */
export function nameFromEmail(email: string): string {
  const local = (email.split("@")[0] ?? "").trim();
  const word = local.split(/[^A-Za-zÀ-ÖØ-öø-ÿ]+/).find((part) => part.length >= 2);
  if (word) return (word[0]!.toUpperCase() + word.slice(1).toLowerCase()).slice(0, 40);
  return local.slice(0, 40) || "Você";
}

export type BodyInput = { weightKg: number | null; heightCm: number | null };

/** Peso (20 a 350 kg, aceita vírgula) e altura (90 a 250 cm), ambos opcionais. */
export function parseBody(rawWeight: unknown, rawHeight: unknown): BodyInput | { error: string } {
  const text = (v: unknown) => (typeof v === "string" ? v.trim().replace(",", ".") : "");
  const w = text(rawWeight);
  const h = text(rawHeight);
  let weightKg: number | null = null;
  let heightCm: number | null = null;
  if (w) {
    const n = Number(w);
    if (!Number.isFinite(n) || n < 20 || n > 350) return { error: "Informe o peso em kg, entre 20 e 350 (ou deixe em branco)." };
    weightKg = Math.round(n * 10) / 10;
  }
  if (h) {
    const n = Number(h);
    if (!Number.isFinite(n) || n < 90 || n > 250) return { error: "Informe a altura em cm, entre 90 e 250 (ou deixe em branco)." };
    heightCm = Math.round(n);
  }
  return { weightKg, heightCm };
}

/**
 * Meta de água inicial. Adultos com peso informado: 35 ml por kg (entre 1,5 e 4 litros, de 100 em 100 ml).
 * Menores: pela idade, sem usar o peso.
 */
export function starterWaterGoal(age: number | null, weightKg: number | null): number {
  const adult = age !== null && age >= ADULT_AGE;
  // Arredonda a 100 ml, o mesmo passo do campo da meta (senão o navegador recusa o valor).
  if (adult && weightKg) return Math.min(4000, Math.max(1500, Math.round((weightKg * 35) / 100) * 100));
  return defaultHydrationGoal(ageGroupOf(age));
}
