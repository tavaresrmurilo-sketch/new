import "server-only";
import { db } from "@/lib/db";
import { featureFlags } from "@/lib/db/schema";
import type { EconomyLevel } from "@/lib/economy";

/** Funcionalidades que o painel pode ligar e desligar sem novo deploy. */
export const FLAGS = {
  assistente: { label: "Assistente", description: "Conversa com o assistente (básico ou com IA).", default: true },
  ia_externa: {
    label: "IA externa para o público",
    description:
      "Libera a IA externa (Cloudflare Workers AI) para maiores de 18 anos que consentirem. Desligada até a revisão dos termos da Cloudflare, da licença do modelo e da privacidade. Desligada, todos usam o modo básico.",
    default: false,
  },
  receitas_ia: { label: "Receitas com IA", description: "Gerar receitas com o provedor de IA (quando configurado).", default: true },
  comunicados: { label: "Comunicados no app", description: "Exibe os comunicados ativos para as pessoas.", default: true },
  link_profissional: { label: "Link do profissional", description: "Criar links para personal trainers editarem fichas.", default: true },
  google_agenda: { label: "Google Agenda", description: "Conectar e sincronizar com o Google Agenda.", default: true },
  cadastro: { label: "Novos cadastros", description: "Permite criar contas novas (com senha ou Google).", default: true },
  codigo_barras: { label: "Código de barras", description: "Consultar produtos pelo código de barras no Open Food Facts.", default: true },
  foto_alimentos: { label: "Alimentos por foto", description: "Estimar alimentos de uma foto com o provedor de IA (quando configurado).", default: true },
  ranking: { label: "Ranking", description: "Ranking de pontos entre quem escolheu participar (maiores de 18 anos, só com apelido sorteado). Desligado, cada pessoa continua vendo os próprios pontos.", default: true },
  monetizacao: {
    label: "Vitrine de planos",
    description: "Mostra os cartões Free e Premium em Ajustes › Seu plano. Só apresenta os planos: nada é cobrado e nada do que é gratuito fica bloqueado.",
    default: true,
  },
  premium_resgates: {
    label: "Ativação de testes e cupons",
    description: "Nesta versão o Premium é só apresentação: ninguém inicia teste gratuito nem resgata cupom, e esta opção não pode ser ligada pelo painel.",
    default: false,
    // Travada: vale sempre o padrão acima, mesmo que o banco diga outra coisa. Destravar exige publicar outra versão.
    locked: true,
  },
} as const;

export type FlagKey = keyof typeof FLAGS;

/** Opção fixa no código desta versão: nem o painel nem um valor guardado no banco a mudam. */
export const isLockedFlag = (key: FlagKey): boolean => "locked" in FLAGS[key];

let cache: { at: number; values: Map<string, boolean> } | null = null;
const TTL_MS = 30_000;

async function load(): Promise<Map<string, boolean>> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.values;
  try {
    const rows = await db.select().from(featureFlags);
    cache = { at: Date.now(), values: new Map(rows.map((r) => [r.key, r.enabled])) };
  } catch {
    cache = { at: Date.now(), values: new Map() };
  }
  return cache.values;
}

/** Valor atual da flag (cache de 30 s por instância). */
export async function isEnabled(key: FlagKey): Promise<boolean> {
  if (isLockedFlag(key)) return FLAGS[key].default;
  const values = await load();
  if (key === "cadastro" && values.get(STORAGE_BRAKE)) return false;
  return values.get(key) ?? FLAGS[key].default;
}

/**
 * Freio de espaço: o monitoramento liga sozinho quando o banco passa de 90% do plano gratuito e solta
 * abaixo de 85% (ver admin/incidents.ts). Enquanto está ligado, ninguém cria conta nova e o teto diário de
 * alterações por conta cai: um abuso não chega a lotar o banco e parar o app para todos.
 */
const STORAGE_BRAKE = "freio_de_espaco";

export async function storageBrake(): Promise<boolean> {
  return (await load()).get(STORAGE_BRAKE) ?? false;
}

export async function setStorageBrake(enabled: boolean): Promise<void> {
  cache = null;
  if ((await storageBrake()) !== enabled) await save(STORAGE_BRAKE, enabled, null);
}

/*
 * Nível de economia (lib/economy.ts): o monitoramento sobe conforme as cotas do mês vão acabando e desce quando sobra
 * (admin/incidents.ts). Fica ao lado das opções do painel porque todo processo já as lê, em memória, a cada 30 s.
 */
const LEVEL_KEYS = { atencao: "nivel_atencao", economia: "nivel_economia" } as const;

export async function economyLevel(): Promise<EconomyLevel> {
  const values = await load();
  return values.get(LEVEL_KEYS.economia) ? "economia" : values.get(LEVEL_KEYS.atencao) ? "atencao" : "normal";
}

export async function setEconomyLevel(level: EconomyLevel): Promise<void> {
  cache = null;
  if ((await economyLevel()) === level) return;
  await save(LEVEL_KEYS.atencao, level === "atencao", null);
  await save(LEVEL_KEYS.economia, level === "economia", null);
}

export async function allFlags(): Promise<Array<{ key: FlagKey; label: string; description: string; enabled: boolean; isDefault: boolean; locked: boolean }>> {
  const values = await load();
  return (Object.keys(FLAGS) as FlagKey[]).map((key) => {
    const locked = isLockedFlag(key);
    const saved = locked ? undefined : values.get(key);
    return { key, label: FLAGS[key].label, description: FLAGS[key].description, enabled: saved ?? FLAGS[key].default, isDefault: saved === undefined, locked };
  });
}

async function save(key: string, enabled: boolean, updatedBy: string | null): Promise<void> {
  await db
    .insert(featureFlags)
    .values({ key, enabled, updatedBy, updatedAt: new Date() })
    .onConflictDoUpdate({ target: featureFlags.key, set: { enabled, updatedBy, updatedAt: new Date() } });
  cache = null;
}

export function setFlag(key: FlagKey, enabled: boolean, adminId: string): Promise<void> {
  return save(key, enabled, adminId);
}

export function resetFlagCache(): void {
  cache = null;
}
