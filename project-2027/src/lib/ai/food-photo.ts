import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { aiConfig, type AiConfig } from "@/lib/env";
import { recordApiUsage } from "@/lib/usage";
import { AiMessageError } from "./errors";
import { imageDataUrl, stripImageMetadata } from "./image-metadata";
import { requestJson } from "./openai";

/**
 * Estimativa dos alimentos de uma foto de refeição com o provedor de IA configurado. Só nomes e
 * porções aproximadas: os valores nutricionais vêm depois da TACO, e tudo é mostrado como
 * estimativa para a pessoa conferir antes de salvar. A foto não é guardada pelo app.
 */

const PhotoOutput = z.object({
  foods: z.array(z.object({ name: z.string(), grams: z.number(), confidence: z.enum(["alta", "media", "baixa"]) })),
  note: z.string(),
});

export type PhotoFood = { name: string; grams: number; confidence: "alta" | "media" | "baixa" };

const SYSTEM = `Você identifica alimentos em fotos de refeições para o diário alimentar de um app de saúde.

Regras:
- Liste cada alimento visível com um nome simples em português do Brasil, parecido com os da Tabela Brasileira de Composição de Alimentos (ex.: "Arroz tipo 1 cozido", "Feijão carioca cozido", "Frango peito grelhado", "Alface crua", "Banana prata").
- Estime a porção de cada um em gramas, como um nutricionista estimaria pela foto. É só uma estimativa: diga a confiança (alta, media ou baixa).
- No máximo 12 itens. Bebidas só se estiverem claramente visíveis.
- Se a imagem não for de comida, devolva a lista vazia e explique em "note".
- Não calcule calorias nem dê conselhos de dieta. "note" tem no máximo uma frase.`;

const MEDIA = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/;

/** Confere a imagem enviada (data URL de JPEG/PNG/WebP, até ~1,5 MB). */
export function parseImageDataUrl(dataUrl: string): { mediaType: "image/jpeg" | "image/png" | "image/webp"; data: string } | null {
  if (typeof dataUrl !== "string" || dataUrl.length > 2_000_000) return null;
  const m = dataUrl.match(MEDIA);
  if (!m) return null;
  return { mediaType: m[1] as "image/jpeg" | "image/png" | "image/webp", data: m[2]! };
}

/** Limpa a resposta do modelo: nomes curtos, porções entre 1 g e 1,5 kg, no máximo 12 itens. */
export function sanitizePhotoFoods(raw: unknown): PhotoFood[] {
  const parsed = PhotoOutput.safeParse(raw);
  if (!parsed.success) return [];
  return parsed.data.foods
    .map((f) => ({ name: f.name.replace(/\s+/g, " ").trim().slice(0, 80), grams: Math.round(Math.min(1500, Math.max(1, f.grams))), confidence: f.confidence }))
    .filter((f) => f.name.length >= 2 && Number.isFinite(f.grams))
    .slice(0, 12);
}

async function viaAnthropic(config: AiConfig, image: { mediaType: "image/jpeg" | "image/png" | "image/webp"; data: string }): Promise<unknown> {
  const client = new Anthropic({ apiKey: config.apiKey, baseURL: config.baseUrl, maxRetries: 2, timeout: 60_000 });
  const message = await client.messages.parse({
    model: config.model,
    max_tokens: 2000,
    system: SYSTEM,
    messages: [
      {
        role: "user",
        content: [
          { type: "image", source: { type: "base64", media_type: image.mediaType, data: image.data } },
          { type: "text", text: "Quais alimentos aparecem nesta refeição e quanto, aproximadamente, de cada um?" },
        ],
      },
    ],
    output_config: { format: zodOutputFormat(PhotoOutput), effort: config.effort },
  });
  if (message.stop_reason === "refusal") throw new AiMessageError("A IA recusou a imagem.");
  return message.parsed_output;
}

async function viaOpenAi(config: AiConfig, dataUrl: string, userId: string | null): Promise<unknown> {
  const schema = z.toJSONSchema(PhotoOutput) as Record<string, unknown>;
  delete schema.$schema;
  return requestJson(config, {
    userId,
    feature: "foto",
    maxTokens: config.provider === "cloudflare" ? 800 : 2000,
    timeoutMs: 60_000,
    schemaName: "alimentos",
    schema,
    messages: [
      { role: "system", content: `${SYSTEM}\n\nResponda somente com JSON no formato {"foods":[{"name":"","grams":0,"confidence":"media"}],"note":""}.` },
      {
        role: "user",
        content: [
          { type: "text", text: "Quais alimentos aparecem nesta refeição e quanto, aproximadamente, de cada um?" },
          { type: "image_url", image_url: { url: dataUrl } },
        ],
      },
    ],
  });
}

/** Alimentos estimados na foto (lista vazia quando não há comida reconhecível). */
export async function identifyFoodsInPhoto(dataUrl: string, userId: string | null): Promise<{ foods: PhotoFood[]; note: string }> {
  const image = parseImageDataUrl(dataUrl);
  if (!image) throw new AiMessageError("Imagem inválida. Use uma foto JPG, PNG ou WebP.");
  // Sem metadados (localização do GPS, aparelho, data) no que vai para o provedor.
  const clean = imageDataUrl(image.mediaType, stripImageMetadata(image.mediaType, image.data));
  const config = aiConfig();
  if (!config) throw new AiMessageError("A IA não está configurada.");
  await recordApiUsage("ia", "fotos");
  try {
    const raw = config.provider === "anthropic" ? await viaAnthropic(config, { ...image, data: clean.split(",")[1]! }) : await viaOpenAi(config, clean, userId);
    const note = (raw as { note?: unknown } | null)?.note;
    return { foods: sanitizePhotoFoods(raw), note: typeof note === "string" ? note.slice(0, 200) : "" };
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) throw new AiMessageError("A chave da API foi recusada.");
    if (err instanceof Anthropic.RateLimitError) throw new AiMessageError("Limite de uso da IA atingido. Tente mais tarde.");
    if (err instanceof Anthropic.APIError) throw new AiMessageError("A IA está indisponível no momento.");
    throw err;
  }
}
