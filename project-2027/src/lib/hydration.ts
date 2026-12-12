/**
 * Hidratação: limites seguros da meta, recipientes personalizados e leitura de comandos de voz
 * ("um copo", "300 ml", "meio litro"). Módulo puro, testado em tests/unit/hydration.test.ts.
 */
/** Recipiente de água para registro rápido (copo, garrafa…). */
export type WaterContainer = { label: string; ml: number };

export const DEFAULT_WATER_CONTAINERS: WaterContainer[] = [
  { label: "Copo", ml: 200 },
  { label: "Caneca", ml: 300 },
  { label: "Garrafa", ml: 500 },
];

/**
 * Faixa permitida para a meta diária. Valores muito baixos não fazem sentido como meta e muito
 * altos podem fazer mal (excesso de água dilui o sódio do sangue); acima disso, só com orientação
 * profissional. Para menores de 18 anos, o teto é menor.
 */
export function waterGoalRange(age: number | null): { min: number; max: number } {
  return age !== null && age >= 18 ? { min: 1000, max: 4000 } : { min: 1000, max: 3000 };
}

/** Meta dentro da faixa segura (metas antigas fora dela continuam salvas; aqui só para exibir). */
export function clampGoal(goal: number, age: number | null): number {
  const { min, max } = waterGoalRange(age);
  return Math.min(max, Math.max(min, goal));
}

export const MAX_CONTAINERS = 6;
export const CONTAINER_ML = { min: 50, max: 2000 } as const;

/** Recipientes válidos: nome de 1 a 20 caracteres, de 50 ml a 2 L, no máximo 6, sem nomes repetidos. */
export function sanitizeContainers(input: ReadonlyArray<{ label?: unknown; ml?: unknown }>): WaterContainer[] {
  const out: WaterContainer[] = [];
  const seen = new Set<string>();
  for (const item of input) {
    const label = typeof item.label === "string" ? item.label.replace(/\s+/g, " ").trim().slice(0, 20) : "";
    const ml = Math.round(Number(item.ml));
    if (!label || !Number.isFinite(ml) || ml < CONTAINER_ML.min || ml > CONTAINER_ML.max) continue;
    const key = normalize(label);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ label, ml });
    if (out.length === MAX_CONTAINERS) break;
  }
  return out;
}

const normalize = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim();

const NUMBER_WORDS: Record<string, number> = {
  um: 1,
  uma: 1,
  dois: 2,
  duas: 2,
  tres: 3,
  quatro: 4,
  cinco: 5,
  meio: 0.5,
  meia: 0.5,
};

/**
 * Quantidade de água de uma frase falada, em ml (null quando não dá para entender ou fica fora de
 * 50 ml a 3 L). Entende mililitros e litros ("300 ml", "1,5 litro", "meio litro") e os recipientes
 * da pessoa ("um copo", "duas garrafas", "caneca").
 */
export function parseVoiceWater(text: string, containers: readonly WaterContainer[]): number | null {
  const t = normalize(text).replace(/(\d),(\d)/g, "$1.$2");
  const num = (s: string | undefined) => (s === undefined ? null : (NUMBER_WORDS[s] ?? (Number.isFinite(Number(s)) ? Number(s) : null)));
  let ml: number | null = null;

  const millis = t.match(/(\d+(?:\.\d+)?)\s*(?:ml|mililitros?|mls)\b/);
  const litres = t.match(/(\d+(?:\.\d+)?|um|uma|meio|meia|dois|duas)\s*(?:l|litros?)\b/);
  if (millis) ml = Number(millis[1]);
  else if (litres) {
    const base = num(litres[1]) ?? 0;
    // "um litro e meio"
    ml = (base + (/(?:l|litros?)\s+e\s+meio\b/.test(t) ? 0.5 : 0)) * 1000;
  } else {
    for (const c of [...containers].sort((a, b) => b.label.length - a.label.length)) {
      const name = normalize(c.label);
      const re = new RegExp(`(?:(\\d+(?:\\.\\d+)?|${Object.keys(NUMBER_WORDS).join("|")})\\s+)?${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}s?\\b`);
      const m = t.match(re);
      if (m) {
        ml = (num(m[1]) ?? 1) * c.ml;
        break;
      }
    }
  }
  if (ml === null || !Number.isFinite(ml)) return null;
  ml = Math.round(ml);
  return ml >= 50 && ml <= 3000 ? ml : null;
}

/** Dias seguidos (até hoje ou ontem) em que a meta foi atingida. */
export function goalStreak(byDay: ReadonlyMap<string, number>, goal: number, days: readonly string[]): number {
  // `days` em ordem crescente, terminando hoje.
  let streak = 0;
  const list = [...days];
  const today = list[list.length - 1];
  if (today && (byDay.get(today) ?? 0) < goal) list.pop(); // hoje ainda pode chegar lá
  for (let i = list.length - 1; i >= 0; i--) {
    if ((byDay.get(list[i]!) ?? 0) >= goal) streak++;
    else break;
  }
  return streak;
}
