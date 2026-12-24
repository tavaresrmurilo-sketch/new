"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { trackFeature } from "@/lib/activity";
import { done, fail, revalidateApp, type ActionResult } from "@/lib/actions";
import { assistantMode } from "@/lib/ai/engine";
import { aiErrorMessage } from "@/lib/ai/errors";
import { readSheetImage } from "@/lib/ai/workout-sheet";
import { countAction } from "@/lib/action-quota";
import { getActionContext } from "@/lib/context";
import { PLANS_FULL } from "@/lib/limits";
import { importPlansFor, roomForPlans, syncGymDaysFor, type ImportedPlan } from "@/lib/training/plan-mutations";
import { DEFAULT_REST, MAX_EXERCISES, MAX_SHEETS } from "@/lib/training/sheet-draft";
import type { ParsedSheet } from "@/lib/training/sheet-parser";
import { parseSchemeInput } from "@/lib/training/set-scheme";
import { safeErrorMessage } from "@/lib/safe-log";
import { zTime } from "@/lib/validation";

/** Leitura da imagem com IA: só com o provedor configurado e com a permissão da pessoa (Ajustes › Assistente). */
export async function readSheetWithAI(dataUrl: string): Promise<ActionResult<{ sheets: ParsedSheet[]; note: string }>> {
  const { user, profile, age } = await getActionContext();
  const mode = await assistantMode(profile, age);
  if (mode.mode !== "ia") return fail("A leitura com IA não está disponível para esta conta. Use a leitura no aparelho, que não precisa de IA.");
  try {
    const result = await readSheetImage(dataUrl, user.id);
    if (result.sheets.length === 0) return fail(result.note || "Nenhum exercício reconhecido nesta imagem.");
    return done(undefined, result);
  } catch (error) {
    console.error("[ficha-ia]", safeErrorMessage(error));
    return fail(aiErrorMessage(error, "A IA não conseguiu ler a imagem."));
  }
}

const importSchema = z.object({
  sheets: z
    .array(
      z.object({
        name: z.string().trim().min(1, { error: "Dê um nome a cada ficha." }).max(80),
        focus: z.string().trim().max(160).optional().default(""),
        weekdays: z.array(z.number().int().min(0).max(6)).max(7).optional().default([]),
        reminderTime: z.union([z.literal(""), zTime]).optional(),
        exercises: z
          .array(
            z.object({
              name: z.string().trim().min(2, { error: "Cada exercício precisa de um nome." }).max(80),
              scheme: z.array(z.object({ reps: z.string().max(20), loadKg: z.number().nullable() })).min(1).max(12),
              restSeconds: z.number().int().min(0).max(600).nullable(),
              notes: z.string().max(500).optional().default(""),
            }),
          )
          .min(1, { error: "Cada ficha precisa de pelo menos um exercício." })
          .max(MAX_EXERCISES, { error: `Cada ficha pode ter até ${MAX_EXERCISES} exercícios.` }),
      }),
    )
    .min(1)
    .max(MAX_SHEETS, { error: `Dá para salvar até ${MAX_SHEETS} fichas de uma vez.` }),
});

export type ImportPayload = z.input<typeof importSchema>;

/**
 * Salva as fichas revisadas pela pessoa, exatamente como conferidas: o nome de cada exercício fica
 * como na ficha (ligado à biblioteca só para a demonstração) e nada é gerado ou substituído.
 */
export async function saveImportedSheets(input: ImportPayload): Promise<ActionResult> {
  const { user } = await getActionContext();
  const parsed = importSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Confira as fichas antes de salvar.");
  const sheets: ImportedPlan[] = [];
  for (const sheet of parsed.data.sheets) {
    const exercises: ImportedPlan["exercises"] = [];
    for (const { name, scheme: raw, restSeconds, notes } of sheet.exercises) {
      const scheme = parseSchemeInput(raw);
      // Nada fica de fora em silêncio: a pessoa corrige e salva de novo.
      if (!scheme) return fail(`Confira as repetições de “${name}” (ex.: 10, 8-12 ou 30s).`);
      exercises.push({ name, scheme, restSeconds: restSeconds ?? DEFAULT_REST, notes: notes.trim() });
    }
    sheets.push({ name: sheet.name, focus: sheet.focus, weekdays: [...new Set(sheet.weekdays)].sort((a, b) => a - b), reminderTime: sheet.reminderTime || null, exercises });
  }
  if (!(await roomForPlans(user.id, sheets.length))) return fail(PLANS_FULL);
  await countAction(user.id, sheets.reduce((n, sheet) => n + sheet.exercises.length, 0));
  const created = await importPlansFor(user.id, { kind: "atleta", name: user.name }, sheets);
  await syncGymDaysFor(user.id);
  await trackFeature(user.id, "ficha_importada");
  revalidateApp();
  redirect(created.length === 1 ? `/treino/fichas/${created[0]}?importada=1` : `/treino/fichas?importadas=${created.length}`);
}
