import "server-only";
import { recordApiUsage } from "@/lib/usage";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import type { MealSlot, Profile } from "@/lib/db/schema";
import { aiConfig, type AiConfig } from "@/lib/env";
import { ALLERGEN_LABEL, DIET_LABEL, type Allergen, type DietaryPattern } from "@/lib/nutrition/ingredients";
import { MEAL_SLOTS, SLOT_LABEL } from "@/lib/nutrition/slots";
import { GOAL_LABEL } from "@/lib/profile-options";
import { requestChat } from "./openai";
import type { RawAiRecipe } from "./recipe-validation";

/** Formato pedido ao modelo (sem restrições numéricas: os limites são aplicados na validação). */
const RecipesOutput = z.object({
  recipes: z.array(
    z.object({
      title: z.string(),
      description: z.string(),
      prepMinutes: z.number().int(),
      servings: z.number().int(),
      slots: z.array(z.enum(MEAL_SLOTS as [MealSlot, ...MealSlot[]])),
      ingredients: z.array(z.object({ name: z.string(), quantity: z.string(), optional: z.boolean() })),
      steps: z.array(z.string()),
      substitutions: z.array(z.object({ ingredient: z.string(), options: z.array(z.string()) })),
      tips: z.string(),
    }),
  ),
});

const RECIPE_SYSTEM = `Você cria receitas caseiras brasileiras, saudáveis e práticas, para quem usa um app de saúde, alimentação e hábitos saudáveis.

Regras obrigatórias:
- Comida de verdade: refeições equilibradas, variadas e saborosas, com alimentos in natura ou minimamente processados. Use os objetivos informados só para escolher ingredientes e combinações. Nunca proponha emagrecimento, déficit calórico, jejum, restrição alimentar, versões "light/diet", nem contagem de calorias ou macronutrientes. Não cite calorias.
- Nunca use ingredientes que contenham os alérgenos informados: nem como opcional, nem nas substituições, nem nas dicas.
- Respeite o padrão alimentar informado.
- Evite os alimentos de que a pessoa não gosta; prefira os favoritos e o que há em casa.
- Receitas práticas e seguras para preparar em casa; se usar fogão, forno ou faca, inclua um cuidado simples nos passos.
- Sem suplementos alimentares.
- Português do Brasil. Ingredientes com nome simples (ex.: "Ovo", "Banana", "Aveia em flocos") e quantidade em medidas caseiras no campo próprio.
- Pré-treino: leve e fácil de digerir, com fonte de carboidrato. Pós-treino: proteína com carboidrato.
- Passos curtos, um por item, sem numeração. Substituições só com opções seguras para a pessoa.
- Não substitui orientação de nutricionista.`;

export type RecipeRequest = {
  slot: MealSlot | null;
  request: string | null;
  maxMinutes: number | null;
  pantry: string[];
  count: number;
};

function describe(profile: Profile, req: RecipeRequest): string {
  const allergies = profile.allergies.map((a) => ALLERGEN_LABEL[a as Allergen] ?? a);
  return [
    `Crie ${req.count} receitas diferentes entre si.`,
    `Refeição: ${req.slot ? SLOT_LABEL[req.slot] : "qualquer uma do dia"}.`,
    req.maxMinutes ? `Tempo máximo de preparo: ${req.maxMinutes} minutos.` : null,
    `Alergias e intolerâncias (proibido): ${allergies.length ? allergies.join(", ") : "nenhuma informada"}.`,
    `Padrão alimentar: ${DIET_LABEL[profile.dietaryPattern as DietaryPattern] ?? profile.dietaryPattern}.`,
    profile.dislikes.length ? `Não gosta de: ${profile.dislikes.join(", ")}.` : null,
    profile.likes.length ? `Gosta de: ${profile.likes.join(", ")}.` : null,
    profile.goals.length ? `Objetivos (só para orientar a escolha dos ingredientes): ${profile.goals.map((g) => GOAL_LABEL[g] ?? g).join(", ")}.` : null,
    req.pantry.length ? `Tem em casa (priorize): ${req.pantry.slice(0, 60).join(", ")}.` : null,
    req.request ? `Pedido da pessoa: ${req.request}` : null,
  ]
    .filter(Boolean)
    .join("\n");
}

async function viaAnthropic(config: AiConfig, profile: Profile, req: RecipeRequest): Promise<RawAiRecipe[]> {
  const client = new Anthropic({ apiKey: config.apiKey, baseURL: config.baseUrl, maxRetries: 2, timeout: 110_000 });
  const message = await client.messages.parse({
    model: config.model,
    max_tokens: 8000,
    system: RECIPE_SYSTEM,
    messages: [{ role: "user", content: describe(profile, req) }],
    output_config: { format: zodOutputFormat(RecipesOutput), effort: config.effort },
  });
  if (message.stop_reason === "refusal") throw new Error("A IA recusou o pedido.");
  if (!message.parsed_output) throw new Error("A IA não devolveu receitas no formato esperado.");
  return message.parsed_output.recipes;
}

async function viaOpenAi(config: AiConfig, profile: Profile, req: RecipeRequest): Promise<RawAiRecipe[]> {
  const schema = z.toJSONSchema(RecipesOutput) as Record<string, unknown>;
  delete schema.$schema;
  const base = {
    max_tokens: 12000,
    messages: [
      {
        role: "system",
        content: `${RECIPE_SYSTEM}\n\nResponda somente com JSON no formato {"recipes":[{"title":"","description":"","prepMinutes":0,"servings":1,"slots":["almoco"],"ingredients":[{"name":"","quantity":"","optional":false}],"steps":[""],"substitutions":[{"ingredient":"","options":[""]}],"tips":""}]}. Valores de slots: ${MEAL_SLOTS.join(", ")}.`,
      },
      { role: "user", content: describe(profile, req) },
    ],
  };
  const state = { model: config.model };
  // Saída estruturada (o provedor garante o formato); sem suporte a ela, modo JSON simples.
  let res = await requestChat(
    config,
    state,
    { ...base, response_format: { type: "json_schema", json_schema: { name: "receitas", strict: true, schema } } },
    { allowSwitch: true, timeoutMs: 110_000 },
  );
  if (res.status === 400) {
    await res.body?.cancel().catch(() => undefined);
    res = await requestChat(config, state, { ...base, response_format: { type: "json_object" } }, { allowSwitch: false, timeoutMs: 110_000 });
  }
  if (!res.ok) {
    if (res.status === 401 || res.status === 403) throw new Error("A chave da API foi recusada.");
    if (res.status === 429) throw new Error("Limite de uso da IA atingido. Tente mais tarde.");
    throw new Error(`A IA respondeu com erro ${res.status}.`);
  }
  const body = (await res.json()) as { choices?: Array<{ message?: { content?: string | null } }> };
  const text = body.choices?.[0]?.message?.content ?? "";
  let data: unknown;
  try {
    data = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
  } catch {
    throw new Error("A IA não devolveu receitas no formato esperado.");
  }
  const parsed = RecipesOutput.safeParse(data);
  if (!parsed.success) throw new Error("A IA não devolveu receitas no formato esperado.");
  return parsed.data.recipes;
}

/** Gera receitas com a IA configurada. A validação (alérgenos etc.) acontece em quem chama. */
export async function generateRecipeDrafts(profile: Profile, req: RecipeRequest): Promise<RawAiRecipe[]> {
  await recordApiUsage("ia", "requisicoes");
  const config = aiConfig();
  if (!config) throw new Error("A IA não está configurada.");
  try {
    return config.provider === "openai" ? await viaOpenAi(config, profile, req) : await viaAnthropic(config, profile, req);
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) throw new Error("A chave da API foi recusada.");
    if (err instanceof Anthropic.RateLimitError) throw new Error("Limite de uso da IA atingido. Tente mais tarde.");
    if (err instanceof Anthropic.APIError) throw new Error("A IA está indisponível no momento.");
    throw err;
  }
}
