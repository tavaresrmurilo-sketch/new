/**
 * Equipamentos de treino. O texto livre de cada exercício ("Halteres e banco", "Banco ou cadeira
 * firme") vira exigências estruturadas — alternativas, cada uma com os itens necessários — para
 * filtrar exercícios e sugerir substitutos com o que a pessoa tem. Itens que existem em qualquer
 * lugar (chão, parede, cadeira, toalha, rua) não contam como exigência. Módulo puro.
 */

export type EquipmentTag =
  | "halteres"
  | "barra"
  | "kettlebell"
  | "banco"
  | "barra_fixa"
  | "maquinas"
  | "elastico"
  | "degrau"
  | "corda"
  | "cardio"
  | "bicicleta"
  | "piscina";

export const EQUIPMENT_OPTIONS: Array<{ value: EquipmentTag; label: string }> = [
  { value: "halteres", label: "Halteres" },
  { value: "barra", label: "Barra e anilhas" },
  { value: "kettlebell", label: "Kettlebell" },
  { value: "banco", label: "Banco" },
  { value: "barra_fixa", label: "Barra fixa" },
  { value: "maquinas", label: "Máquinas e polias" },
  { value: "elastico", label: "Elástico" },
  { value: "degrau", label: "Degrau, step ou escada" },
  { value: "corda", label: "Corda de pular" },
  { value: "cardio", label: "Esteira, ergométrica, elíptico ou remo" },
  { value: "bicicleta", label: "Bicicleta" },
  { value: "piscina", label: "Piscina" },
];

export const EQUIPMENT_LABEL: Record<EquipmentTag, string> = Object.fromEntries(EQUIPMENT_OPTIONS.map((o) => [o.value, o.label])) as Record<EquipmentTag, string>;

const TAGS = new Set<string>(EQUIPMENT_OPTIONS.map((o) => o.value));

export function isEquipmentTag(value: string): value is EquipmentTag {
  return TAGS.has(value);
}

/** Mantém só itens conhecidos, sem repetição, na ordem da lista de opções. */
export function sanitizeEquipment(values: readonly string[]): EquipmentTag[] {
  const chosen = new Set(values);
  return EQUIPMENT_OPTIONS.map((o) => o.value).filter((v) => chosen.has(v));
}

/** O que costuma existir numa academia (usado quando a pessoa ainda não informou). */
export const GYM_EQUIPMENT: EquipmentTag[] = ["halteres", "barra", "kettlebell", "banco", "barra_fixa", "maquinas", "elastico", "degrau", "corda", "cardio"];

/** Equipamentos considerados quando a pessoa não informou: os de academia ou só o peso corporal. */
export function defaultEquipmentFor(place: string): EquipmentTag[] {
  return place === "academia" || place === "misto" ? GYM_EQUIPMENT : [];
}

/** Equipamentos disponíveis: os informados no perfil ou, se nenhum, o padrão do local de treino. */
export function availableEquipment(informed: readonly string[], place: string): { tags: Set<EquipmentTag>; informed: boolean } {
  const clean = sanitizeEquipment(informed);
  return clean.length > 0 ? { tags: new Set(clean), informed: true } : { tags: new Set(defaultEquipmentFor(place)), informed: false };
}

/** Palavra-chave → item. A ordem importa ("barra fixa" antes de "barra"). "livre" = existe em qualquer lugar. */
const KEYWORDS: Array<[RegExp, EquipmentTag | "livre"]> = [
  [/barra fixa/, "barra_fixa"],
  [/ergom[eé]tric|erg[oô]metro|el[ií]ptic|esteira|\bremo\b/, "cardio"],
  [/bicicleta|\bbike\b/, "bicicleta"],
  [/m[aá]quina|polia|cabo|leg press|peck deck|crossover/, "maquinas"],
  [/kettlebell/, "kettlebell"],
  [/halter/, "halteres"],
  [/barra|anilha|rack/, "barra"],
  [/banco/, "banco"],
  [/el[aá]stic|miniband/, "elastico"],
  [/degrau|step|escada|caixa/, "degrau"],
  [/corda/, "corda"],
  [/piscina/, "piscina"],
  [/peso corporal|nenhum|parede|batente|cadeira|mesa|toalha|faixa|colchonete|tapete|ch[aã]o|espa[cç]o livre|\brua\b|parque|quintal|m[uú]sica/, "livre"],
];

/**
 * Exigências de um texto de equipamento: lista de alternativas (basta uma), cada uma com os itens
 * necessários juntos. Alternativa vazia = dá para fazer sem equipamento. Trechos entre parênteses
 * ("opcional: halteres") não são exigência. Texto que não reconhecemos (exercício criado pela
 * pessoa) também não restringe: quem criou sabe o que tem.
 */
export function parseEquipment(text: string): EquipmentTag[][] {
  const clean = text
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .trim();
  if (!clean) return [[]];
  const alternatives = clean
    .split(/,|\s+ou\s+|\//)
    .map((a) => a.trim())
    .filter(Boolean);
  if (alternatives.length === 0) return [[]];
  return alternatives.map((alt) => {
    const tags = new Set<EquipmentTag>();
    for (const atom of alt.split(/\s+e\s+|\s*\+\s*/)) {
      const hit = KEYWORDS.find(([re]) => re.test(atom));
      if (hit && hit[1] !== "livre") tags.add(hit[1]);
    }
    return [...tags];
  });
}

/** Dá para fazer com os itens disponíveis? */
export function canDoWith(equipmentText: string, available: ReadonlySet<EquipmentTag>): boolean {
  return parseEquipment(equipmentText).some((alt) => alt.every((t) => available.has(t)));
}

/** Itens que faltam para a alternativa mais próxima (vazio quando já dá para fazer). */
export function missingEquipment(equipmentText: string, available: ReadonlySet<EquipmentTag>): EquipmentTag[] {
  let best: EquipmentTag[] | null = null;
  for (const alt of parseEquipment(equipmentText)) {
    const missing = alt.filter((t) => !available.has(t));
    if (!best || missing.length < best.length) best = missing;
    if (missing.length === 0) break;
  }
  return best ?? [];
}

/** Dá para fazer sem nenhum equipamento (peso corporal, parede, cadeira…)? */
export function needsNoEquipment(equipmentText: string): boolean {
  return parseEquipment(equipmentText).some((alt) => alt.length === 0);
}

/* ------------------------------- Substitutos ------------------------------- */

export type SubstituteCandidate = {
  id: string;
  name: string;
  muscleGroup: string;
  category: string;
  equipment: string;
  measure: string;
};

export type Substitute<T extends SubstituteCandidate = SubstituteCandidate> = T & { doable: boolean; missing: EquipmentTag[]; score: number };

/** Grupos musculares próximos o bastante para uma troca fazer sentido. */
const RELATED_GROUPS: Record<string, string[]> = {
  pernas: ["gluteos"],
  gluteos: ["pernas"],
};

const firstWord = (name: string) =>
  name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .split(/[\s(]+/)[0] ?? "";

/**
 * Exercícios que podem substituir `target`: mesmo grupo muscular (ou grupo próximo), de preferência
 * da mesma categoria, com a mesma forma de registro e possíveis com os equipamentos disponíveis.
 * Os que exigem algo que a pessoa não tem vêm por último, marcados com o que falta.
 */
export function findSubstitutes<T extends SubstituteCandidate>(
  target: SubstituteCandidate,
  pool: readonly T[],
  available: ReadonlySet<EquipmentTag> | null,
  limit = 5,
): Array<Substitute<T>> {
  const related = RELATED_GROUPS[target.muscleGroup] ?? [];
  const targetWord = firstWord(target.name);
  const scored: Array<Substitute<T>> = [];
  for (const candidate of pool) {
    if (candidate.id === target.id) continue;
    const sameGroup = candidate.muscleGroup === target.muscleGroup;
    if (!sameGroup && !related.includes(candidate.muscleGroup)) continue;
    const missing = available ? missingEquipment(candidate.equipment, available) : [];
    const doable = missing.length === 0;
    let score = sameGroup ? 10 : 4;
    if (candidate.category === target.category) score += 4;
    if (candidate.measure === target.measure) score += 3;
    else score -= 2;
    if (targetWord.length > 3 && firstWord(candidate.name) === targetWord) score += 3;
    if (!doable) score -= 12;
    scored.push({ ...candidate, doable, missing, score });
  }
  return scored.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, "pt-BR")).slice(0, limit);
}
