"use server";

import { redirect } from "next/navigation";
import { extractText, getDocumentProxy } from "unpdf";
import { z } from "zod";
import { trackFeature } from "@/lib/activity";
import { done, fail, revalidateApp, type ActionResult } from "@/lib/actions";
import { assistantMode } from "@/lib/ai/engine";
import { readSheetImage } from "@/lib/ai/workout-sheet";
import { getContext } from "@/lib/context";
import { db } from "@/lib/db";
import { workoutPlanExercises } from "@/lib/db/schema";
import { createPlanFor, exerciseResolver, PLAN_COLORS, syncGymDaysFor } from "@/lib/training/plan-mutations";
import type { ParsedSheet } from "@/lib/training/sheet-parser";
import { parseSchemeInput, summarizeScheme } from "@/lib/training/set-scheme";
import { zTime } from "@/lib/validation";

const MAX_PDF_BYTES = 4 * 1024 * 1024;

/** Texto de uma ficha em PDF (lido no servidor, sem guardar o arquivo nem enviar a terceiros). */
export async function extractPdfText(formData: FormData): Promise<ActionResult<{ text: string }>> {
  await getContext();
  const file = formData.get("arquivo");
  if (!(file instanceof File) || file.size === 0) return fail("Escolha um arquivo PDF.");
  if (file.size > MAX_PDF_BYTES) return fail("O PDF pode ter até 4 MB.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!(bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46)) return fail("O arquivo não é um PDF.");
  try {
    const pdf = await getDocumentProxy(bytes);
    const { text } = await extractText(pdf, { mergePages: true });
    const content = (Array.isArray(text) ? text.join("\n") : text).replace(/[ \t]+\n/g, "\n").trim();
    if (content.replace(/\s/g, "").length < 10) {
      return fail("Este PDF parece ser uma imagem escaneada. Tire uma captura de tela (ou foto) da ficha e use a opção de imagem.");
    }
    return done(undefined, { text: content.slice(0, 20_000) });
  } catch {
    return fail("Não foi possível ler este PDF. Tente uma captura de tela da ficha.");
  }
}

/** Leitura da imagem com IA: só com o provedor configurado e com a permissão da pessoa (Ajustes › Assistente). */
export async function readSheetWithAI(dataUrl: string): Promise<ActionResult<{ sheets: ParsedSheet[]; note: string }>> {
  const { user, profile, age } = await getContext();
  const mode = await assistantMode(profile, age);
  if (mode.mode !== "ia") return fail("A leitura com IA não está disponível para esta conta. Use a leitura no aparelho, que não precisa de IA.");
  try {
    const result = await readSheetImage(dataUrl, user.id);
    if (result.sheets.length === 0) return fail(result.note || "Nenhum exercício reconhecido nesta imagem.");
    return done(undefined, result);
  } catch (error) {
    return fail(error instanceof Error ? error.message : "A IA não conseguiu ler a imagem.");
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
          .max(40),
      }),
    )
    .min(1)
    .max(8),
});

export type ImportPayload = z.input<typeof importSchema>;

/**
 * Salva as fichas revisadas pela pessoa, exatamente como conferidas: o nome de cada exercício fica
 * como na ficha (ligado à biblioteca só para a demonstração) e nada é gerado ou substituído.
 */
export async function saveImportedSheets(input: ImportPayload): Promise<ActionResult> {
  const { user } = await getContext();
  const parsed = importSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Confira as fichas antes de salvar.");
  const actor = { kind: "atleta" as const, name: user.name };
  const resolver = await exerciseResolver(user.id);
  const created: string[] = [];
  for (const [i, sheet] of parsed.data.sheets.entries()) {
    const planId = await createPlanFor(user.id, actor, {
      name: sheet.name,
      focus: sheet.focus,
      notes: "",
      weekdays: [...new Set(sheet.weekdays)].sort((a, b) => a - b),
      color: PLAN_COLORS[i % PLAN_COLORS.length]!,
      reminderTime: sheet.reminderTime ? sheet.reminderTime : null,
    });
    created.push(planId);
    let position = 0;
    for (const exercise of sheet.exercises) {
      const scheme = parseSchemeInput(exercise.scheme);
      if (!scheme) continue;
      const resolved = await resolver.resolve({ name: exercise.name, reps: scheme.map((s) => s.reps) });
      if (!resolved) continue;
      await db.insert(workoutPlanExercises).values({
        planId,
        exerciseId: resolved.id,
        position: position++,
        ...summarizeScheme(scheme),
        restSeconds: exercise.restSeconds ?? 60,
        notes: exercise.notes.trim(),
        setScheme: scheme,
      });
    }
  }
  await syncGymDaysFor(user.id);
  await trackFeature(user.id, "ficha_importada");
  revalidateApp();
  redirect(created.length === 1 ? `/treino/fichas/${created[0]}?importada=1` : `/treino/fichas?importadas=${created.length}`);
}
