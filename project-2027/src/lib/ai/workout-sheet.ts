import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { aiConfig, type AiConfig } from "@/lib/env";
import type { ParsedSheet } from "@/lib/training/sheet-parser";
import { cleanLoad, cleanReps, MAX_SETS } from "@/lib/training/set-scheme";
import { recordApiUsage } from "@/lib/usage";
import { AiMessageError } from "./errors";
import { parseImageDataUrl } from "./food-photo";
import { imageDataUrl, stripImageMetadata } from "./image-metadata";
import { requestJson } from "./openai";

/**
 * Leitura de uma ficha de treino em imagem com o provedor de IA configurado, só quando a pessoa
 * permite (mesmas regras do assistente). A IA apenas TRANSCREVE: nada é inventado, trocado ou
 * "melhorado". O resultado passa pela revisão da pessoa antes de salvar; a imagem não é guardada.
 */

const SheetOutput = z.object({
  sheets: z.array(
    z.object({
      name: z.string(),
      weekdays: z.array(z.number()),
      exercises: z.array(
        z.object({
          name: z.string(),
          sets: z.number(),
          reps: z.array(z.string()),
          loadsKg: z.array(z.number().nullable()),
          restSeconds: z.number().nullable(),
          notes: z.string(),
        }),
      ),
    }),
  ),
  note: z.string(),
});

const SYSTEM = `Você transcreve fichas de treino de academia a partir de imagens (foto do papel, captura de tela de outro aplicativo ou PDF).

Regras:
- Transcreva exatamente o que está na ficha. Não invente, não complete, não troque exercícios, séries, repetições ou cargas, e não dê conselhos.
- Cada ficha (Treino A, B, C...) vira um item de "sheets". Sem divisão visível, use uma só ficha chamada "Treino A".
- "weekdays": dias indicados na ficha (0 = domingo, 1 = segunda ... 6 = sábado); vazio se não houver.
- Para cada exercício: o nome como escrito; "sets" (número de séries); "reps": as repetições de cada série (ex.: ["12","10","8"], ou ["10"] se todas iguais, "30s" para tempo, "falha"); "loadsKg": a carga de cada série em kg (null quando não houver); "restSeconds": descanso em segundos (null se não houver); "notes": observações do instrutor ("" se não houver).
- Se a imagem não for uma ficha de treino, devolva "sheets" vazio e explique em "note" (uma frase).`;

function toParsed(raw: z.infer<typeof SheetOutput>): ParsedSheet[] {
  return raw.sheets.slice(0, 8).map((sheet, i) => ({
    name: sheet.name.replace(/\s+/g, " ").trim().slice(0, 80) || `Treino ${String.fromCharCode(65 + i)}`,
    focus: "",
    weekdays: [...new Set(sheet.weekdays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort((a, b) => a - b),
    exercises: sheet.exercises.slice(0, 40).flatMap((e) => {
      const name = e.name.replace(/\s+/g, " ").trim().slice(0, 80);
      if (name.length < 2) return [];
      const reps = e.reps.map(cleanReps).filter(Boolean);
      const count = Math.min(MAX_SETS, Math.max(1, Math.round(e.sets) || reps.length || 1));
      const scheme = Array.from({ length: count }, (_, n) => ({
        reps: reps[n] ?? reps[reps.length - 1] ?? "10",
        loadKg: cleanLoad(e.loadsKg[n] ?? e.loadsKg[e.loadsKg.length - 1] ?? null),
      }));
      return [{ name, scheme, restSeconds: e.restSeconds && e.restSeconds > 0 ? Math.min(600, Math.round(e.restSeconds)) : null, notes: e.notes.trim().slice(0, 500), source: "IA", doubt: e.sets ? null : "Número de séries não encontrado: confira na ficha.", lines: [] }];
    }),
  }));
}

async function viaAnthropic(config: AiConfig, image: { mediaType: "image/jpeg" | "image/png" | "image/webp"; data: string }) {
  const client = new Anthropic({ apiKey: config.apiKey, baseURL: config.baseUrl, maxRetries: 2, timeout: 90_000 });
  const message = await client.messages.parse({
    model: config.model,
    max_tokens: 8000,
    system: SYSTEM,
    messages: [
      {
        role: "user",
        content: [
          { type: "image", source: { type: "base64", media_type: image.mediaType, data: image.data } },
          { type: "text", text: "Transcreva esta ficha de treino." },
        ],
      },
    ],
    output_config: { format: zodOutputFormat(SheetOutput), effort: config.effort },
  });
  if (message.stop_reason === "refusal") throw new AiMessageError("A IA recusou a imagem.");
  return message.parsed_output;
}

async function viaOpenAi(config: AiConfig, dataUrl: string, userId: string | null): Promise<unknown> {
  const schema = z.toJSONSchema(SheetOutput) as Record<string, unknown>;
  delete schema.$schema;
  return requestJson(config, {
    userId,
    feature: "ficha",
    maxTokens: config.provider === "cloudflare" ? 2500 : 8000,
    timeoutMs: 90_000,
    schemaName: "ficha",
    schema,
    // Na Cloudflare, a saída estruturada por esquema fazia o modelo se repetir até o limite:
    // o formato vai nas instruções e a resposta é conferida pelo esquema do app do mesmo jeito.
    structured: config.provider !== "cloudflare",
    messages: [
      {
        role: "system",
        content:
          config.provider === "cloudflare"
            ? `${SYSTEM}\n\nResponda somente com um JSON compacto, numa linha, no formato {"sheets":[{"name":"","weekdays":[],"exercises":[{"name":"","sets":0,"reps":[""],"loadsKg":[null],"restSeconds":null,"notes":""}]}],"note":""}.`
            : SYSTEM,
      },
      {
        role: "user",
        content: [
          { type: "text", text: "Transcreva esta ficha de treino." },
          { type: "image_url", image_url: { url: dataUrl } },
        ],
      },
    ],
  });
}

export async function readSheetImage(dataUrl: string, userId: string | null): Promise<{ sheets: ParsedSheet[]; note: string }> {
  const image = parseImageDataUrl(dataUrl);
  if (!image) throw new AiMessageError("Imagem inválida. Use JPG, PNG ou WebP.");
  // Sem metadados (localização do GPS, aparelho, data) no que vai para o provedor.
  const clean = imageDataUrl(image.mediaType, stripImageMetadata(image.mediaType, image.data));
  const config = aiConfig();
  if (!config) throw new AiMessageError("A IA não está configurada.");
  await recordApiUsage("ia", "fichas");
  try {
    const raw = config.provider === "anthropic" ? await viaAnthropic(config, { ...image, data: clean.split(",")[1]! }) : await viaOpenAi(config, clean, userId);
    const parsed = SheetOutput.safeParse(raw);
    if (!parsed.success) throw new AiMessageError("A IA não devolveu a ficha no formato esperado.");
    return { sheets: toParsed(parsed.data), note: parsed.data.note.slice(0, 200) };
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) throw new AiMessageError("A chave da API foi recusada.");
    if (err instanceof Anthropic.RateLimitError) throw new AiMessageError("Limite de uso da IA atingido. Tente mais tarde.");
    if (err instanceof Anthropic.APIError) throw new AiMessageError("A IA está indisponível no momento.");
    throw err;
  }
}
