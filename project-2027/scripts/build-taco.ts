/**
 * Gera src/lib/nutrition/taco-data.ts a partir dos dados públicos da TACO e das medidas caseiras
 * da POF/IBGE. Não roda no build: os arquivos de entrada não ficam no repositório.
 *
 *   curl -O https://raw.githubusercontent.com/brolesi/taco/b800c910dfc9d2e8e6bab45dd42e5b8f5167b466/data/processed/taco/taco_composicao.csv
 *   curl -O https://raw.githubusercontent.com/ianhudsonai/taco-br-mcp/main/data/household.json
 *   npx tsx scripts/build-taco.ts taco_composicao.csv household.json
 *
 * Regras: valores por 100 g de parte comestível, arredondados à precisão impressa na TACO (energia,
 * cálcio e sódio inteiros; demais com uma casa); 1e-05 no CSV é "traço" (Tr); célula vazia é "a TACO
 * não publica" (null, nunca zero); médias de carboidrato levemente negativas viram 0.
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const [csvPath, householdPath] = process.argv.slice(2);
if (!csvPath || !householdPath) {
  console.error("uso: npx tsx scripts/build-taco.ts taco_composicao.csv household.json");
  process.exit(1);
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.length > 1);
}

const csvText = readFileSync(csvPath, "utf8");
const householdText = readFileSync(householdPath, "utf8");
const sha = (s: string) => createHash("sha256").update(s).digest("hex");

const [header, ...data] = parseCsv(csvText);
const col = (name: string) => {
  const i = header.indexOf(name);
  if (i < 0) throw new Error(`coluna ausente: ${name}`);
  return i;
};

type Value = number | null | "Tr";
function value(raw: string, digits: number, clampNegative = false): Value {
  if (raw === "") return null;
  const n = Number(raw);
  if (!Number.isFinite(n)) throw new Error(`valor inválido: ${raw}`);
  if (Math.abs(n - 1e-5) < 1e-9) return "Tr";
  const v = clampNegative && n < 0 ? 0 : n;
  const f = 10 ** digits;
  return Math.round(v * f + (v >= 0 ? 1e-9 : -1e-9)) / f;
}

const categories: string[] = [];
const foods = data.map((r) => {
  const category = r[col("categoria")];
  if (!categories.includes(category)) categories.push(category);
  return [
    Number(r[col("numero_alimento")]),
    r[col("descricao")],
    categories.indexOf(category),
    value(r[col("energia_kcal")], 0),
    value(r[col("proteina_g")], 1),
    value(r[col("lipideos_g")], 1),
    value(r[col("carboidrato_g")], 1, true),
    value(r[col("fibra_g")], 1),
    value(r[col("calcio_mg")], 0),
    value(r[col("ferro_mg")], 1),
    value(r[col("sodio_mg")], 0),
  ] as const;
});

// Conferência com valores impressos na TACO (kcal por 100 g).
const expected: Array<[number, number]> = [
  [3, 128], // Arroz, tipo 1, cozido
  [561, 76], // Feijão, carioca, cozido
  [182, 98], // Banana, prata, crua
  [53, 300], // Pão, trigo, francês
  [488, 146], // Ovo, de galinha, inteiro, cozido/10minutos
  [410, 159], // Frango, peito, sem pele, grelhado
];
for (const [id, kcal] of expected) {
  const food = foods.find((f) => f[0] === id);
  if (!food || food[3] !== kcal) throw new Error(`conferência falhou para ${id}: ${food?.[3]} ≠ ${kcal}`);
}
if (foods.find((f) => f[0] === 458)?.[3] !== null) throw new Error("leite integral deveria estar sem energia publicada");

const household = JSON.parse(householdText) as { foods: Array<{ taco_id: number; measures: Array<{ measure: string; grams: number }> }> };
const measures: Record<number, Array<[string, number]>> = {};
for (const f of household.foods) {
  if (!foods.some((x) => x[0] === f.taco_id)) throw new Error(`medida para alimento inexistente: ${f.taco_id}`);
  const seen = new Set<string>();
  measures[f.taco_id] = f.measures
    .filter((m) => m.grams > 0 && !seen.has(m.measure) && seen.add(m.measure))
    .map((m) => [m.measure, Math.round(m.grams * 10) / 10] as [string, number]);
}

const out = `// Arquivo gerado por scripts/build-taco.ts — não edite à mão.
//
// Composição: TACO — Tabela Brasileira de Composição de Alimentos, 4ª ed. revisada e ampliada
// (NEPA/UNICAMP, 2011). "É permitida a reprodução total ou parcial do material, desde que seja
// citada a fonte." CSV processado por github.com/brolesi/taco (commit b800c910dfc9d2e8e6bab45dd42e5b8f5167b466),
// sha256 ${sha(csvText)}.
// Medidas caseiras: IBGE, POF 2008-2009 — Tabela de Medidas Referidas para os Alimentos Consumidos
// no Brasil; ligação TACO ↔ POF curada pelo projeto taco-br-mcp (MIT), sha256 ${sha(householdText)}.
//
// Linha: [id TACO, descrição, categoria, kcal, proteína g, lipídeos g, carboidrato g, fibra g,
// cálcio mg, ferro mg, sódio mg] por 100 g. null = a TACO não publica; "Tr" = traço.

export type TacoValue = number | null | "Tr";
export type TacoRow = readonly [number, string, number, TacoValue, TacoValue, TacoValue, TacoValue, TacoValue, TacoValue, TacoValue, TacoValue];

export const TACO_CATEGORIES: readonly string[] = ${JSON.stringify(categories)};

export const TACO_FOODS: readonly TacoRow[] = [
${foods.map((f) => `  ${JSON.stringify(f)},`).join("\n")}
];

/** Medidas caseiras (nome, gramas) por id da TACO. */
export const TACO_MEASURES: Readonly<Record<number, ReadonlyArray<readonly [string, number]>>> = ${JSON.stringify(measures)};
`;
const target = path.join(process.cwd(), "src/lib/nutrition/taco-data.ts");
writeFileSync(target, out);
console.log(`[taco] ${foods.length} alimentos, ${categories.length} categorias, medidas para ${Object.keys(measures).length} alimentos → ${target}`);
