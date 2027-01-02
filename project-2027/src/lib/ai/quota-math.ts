/**
 * Contas da cota da IA externa (funções puras, testáveis sem banco).
 *
 * Preços oficiais da Cloudflare Workers AI em neurônios por milhão de tokens (tabela "LLM model
 * pricing", consultada em 18/12/2026). A cota gratuita é de 10.000 neurônios por dia.
 */
export const NEURON_PRICES: Record<string, { input: number; output: number }> = {
  "@cf/google/gemma-4-26b-a4b-it": { input: 9091, output: 27273 },
  "@cf/meta/llama-3.2-11b-vision-instruct": { input: 4410, output: 61493 },
  "@cf/meta/llama-3.1-8b-instruct-fp8-fast": { input: 4119, output: 34868 },
  "@cf/meta/llama-4-scout-17b-16e-instruct": { input: 24545, output: 77273 },
  "@cf/mistralai/mistral-small-3.1-24b-instruct": { input: 31876, output: 50488 },
  "@cf/openai/gpt-oss-20b": { input: 18182, output: 27273 },
  "@cf/qwen/qwen3-30b-a3b-fp8": { input: 4625, output: 30475 },
};

/**
 * Modelos que a Cloudflare só libera com cobrança (plano pago ou créditos), segundo a página de
 * preços de 18/12/2026. O app nunca usa estes: a IA precisa caber na cota gratuita.
 */
export const PAID_ONLY_MODELS = new Set([
  "@cf/moonshotai/kimi-k2.6",
  "@cf/moonshotai/kimi-k2.7-code",
  "@cf/zai-org/glm-5.2",
  "@cf/zai-org/glm-5.3",
  "@cf/zai-org/glm-5.3-flash",
  "@cf/deepseek-ai/deepseek-v4-flash-0731",
  "@cf/deepseek-ai/deepseek-v4.1-flash-1017",
  "@cf/deepseek-ai/deepseek-v4.1-flash-1214",
  "@cf/deepseek-ai/deepseek-v4-pro-0813",
  "@cf/thinkingmachines/inkling-2-small",
]);

/** Modelo fora da tabela: preço alto de propósito, para o teto diário agir antes de passar da cota. */
export const UNKNOWN_MODEL_PRICE = { input: 60_000, output: 300_000 };

/** Tokens que uma imagem ocupa na entrada (estimativa conservadora; o valor real vem na resposta). */
export const IMAGE_TOKENS = 1_200;

export function neuronsFor(model: string, inputTokens: number, outputTokens: number): number {
  const price = NEURON_PRICES[model] ?? UNKNOWN_MODEL_PRICE;
  return (Math.max(0, inputTokens) * price.input + Math.max(0, outputTokens) * price.output) / 1_000_000;
}

type Part = { type?: string; text?: string; image_url?: unknown };

function contentChars(content: unknown): { chars: number; images: number } {
  if (typeof content === "string") return { chars: content.length, images: 0 };
  if (!Array.isArray(content)) return { chars: 0, images: 0 };
  let chars = 0;
  let images = 0;
  for (const part of content as Part[]) {
    if (part?.type === "image_url") images += 1;
    else if (typeof part?.text === "string") chars += part.text.length;
  }
  return { chars, images };
}

/**
 * Tokens de entrada estimados de um pedido "chat/completions": mensagens, chamadas de ferramenta,
 * definições das ferramentas e formato de saída. Conta 3 caracteres por token (para cima) e um
 * valor fixo por imagem — nunca o tamanho do base64.
 */
export function estimateInputTokens(body: Record<string, unknown>): number {
  let chars = 0;
  let images = 0;
  let messages = 0;
  for (const m of (Array.isArray(body.messages) ? body.messages : []) as Array<Record<string, unknown>>) {
    messages += 1;
    const c = contentChars(m.content);
    chars += c.chars;
    images += c.images;
    if (Array.isArray(m.tool_calls)) chars += JSON.stringify(m.tool_calls).length;
  }
  if (Array.isArray(body.tools)) chars += JSON.stringify(body.tools).length;
  if (body.response_format) chars += JSON.stringify(body.response_format).length;
  return Math.ceil(chars / 3) + messages * 8 + images * IMAGE_TOKENS;
}

/** Com esta parte da cota do dia usada, perguntas que o app responde por inteiro não gastam mais IA. */
export const SAVE_FROM = 0.5;
/** Com esta parte usada, o que resta fica para quem ainda usou pouco. */
export const SHARE_FROM = 0.6;
/** A parte de cada pessoa quando a cota do dia está acabando: um terço do limite dela (3 ou 4 perguntas). */
export const fairShare = (userLimit: number): number => Math.round(userLimit / 3);

/** Saída máxima pedida (o que o modelo pode gerar no pior caso). */
export function outputBudget(body: Record<string, unknown>): number {
  const value = body.max_completion_tokens ?? body.max_tokens;
  return typeof value === "number" && value > 0 ? value : 1024;
}
