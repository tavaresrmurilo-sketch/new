/**
 * Catálogo de ingredientes: liga o texto livre da despensa ("peito de frango", "aipim") às
 * chaves usadas nas receitas, e informa alérgenos e origem animal para os filtros.
 */

export type Allergen =
  | "gluten"
  | "leite"
  | "lactose"
  | "ovo"
  | "amendoim"
  | "castanhas"
  | "soja"
  | "peixe"
  | "frutos_do_mar"
  | "gergelim";

export const ALLERGEN_LABEL: Record<Allergen, string> = {
  gluten: "Glúten",
  leite: "Proteína do leite (APLV)",
  lactose: "Lactose (intolerância)",
  ovo: "Ovo",
  amendoim: "Amendoim",
  castanhas: "Castanhas e nozes",
  soja: "Soja",
  peixe: "Peixe",
  frutos_do_mar: "Frutos do mar",
  gergelim: "Gergelim",
};

export type DietaryPattern = "onivoro" | "pescetariano" | "vegetariano" | "vegano";

export const DIET_LABEL: Record<DietaryPattern, string> = {
  onivoro: "Onívoro (como de tudo)",
  pescetariano: "Pescetariano",
  vegetariano: "Vegetariano",
  vegano: "Vegano",
};

export type PantryCategory =
  | "hortifruti"
  | "proteinas"
  | "laticinios"
  | "graos"
  | "padaria"
  | "temperos"
  | "oleaginosas"
  | "bebidas"
  | "congelados"
  | "outros";

export const PANTRY_CATEGORY_LABEL: Record<PantryCategory, string> = {
  hortifruti: "Frutas, verduras e legumes",
  proteinas: "Carnes, ovos e proteínas",
  laticinios: "Leites e derivados",
  graos: "Grãos, cereais e massas",
  padaria: "Pães e padaria",
  temperos: "Temperos e molhos",
  oleaginosas: "Castanhas e sementes",
  bebidas: "Bebidas",
  congelados: "Congelados",
  outros: "Outros",
};

type Animal = "carne" | "peixe" | "frutos_do_mar" | "ovo" | "laticinio" | "mel";

export type IngredientInfo = {
  key: string;
  label: string;
  category: PantryCategory;
  synonyms: string[];
  allergens?: Allergen[];
  animal?: Animal;
  /** Itens básicos que consideramos presentes em qualquer cozinha. */
  staple?: boolean;
};

export const INGREDIENTS: IngredientInfo[] = [
  // Proteínas
  { key: "ovo", label: "Ovos", category: "proteinas", synonyms: ["ovo", "ovos", "ovo caipira", "clara", "claras", "gema"], allergens: ["ovo"], animal: "ovo" },
  { key: "frango", label: "Frango", category: "proteinas", synonyms: ["frango", "peito de frango", "file de frango", "sobrecoxa", "coxa de frango", "frango desfiado", "frango cozido", "sassami"], animal: "carne" },
  { key: "carne_moida", label: "Carne moída", category: "proteinas", synonyms: ["carne moida", "patinho moido", "acem moido", "moida", "carne de hamburguer"], animal: "carne" },
  { key: "carne_bovina", label: "Carne bovina", category: "proteinas", synonyms: ["carne", "carne bovina", "patinho", "alcatra", "acem", "musculo", "contrafile", "bife", "coxao mole", "maminha"], animal: "carne" },
  { key: "peixe", label: "Peixe", category: "proteinas", synonyms: ["peixe", "tilapia", "merluza", "pescada", "file de peixe", "salmao", "saint peter", "linguado", "cacao"], allergens: ["peixe"], animal: "peixe" },
  { key: "atum", label: "Atum em lata", category: "proteinas", synonyms: ["atum", "atum em lata", "atum ralado", "atum solido"], allergens: ["peixe"], animal: "peixe" },
  { key: "sardinha", label: "Sardinha", category: "proteinas", synonyms: ["sardinha", "sardinha em lata"], allergens: ["peixe"], animal: "peixe" },
  { key: "camarao", label: "Camarão", category: "proteinas", synonyms: ["camarao", "camaroes"], allergens: ["frutos_do_mar"], animal: "frutos_do_mar" },
  { key: "proteina_de_soja", label: "Proteína de soja", category: "proteinas", synonyms: ["proteina de soja", "proteina texturizada de soja", "carne de soja", "pts"], allergens: ["soja"] },
  { key: "tofu", label: "Tofu", category: "proteinas", synonyms: ["tofu"], allergens: ["soja"] },
  { key: "grao_de_bico", label: "Grão-de-bico", category: "graos", synonyms: ["grao de bico", "graodebico"] },
  { key: "lentilha", label: "Lentilha", category: "graos", synonyms: ["lentilha", "lentilhas"] },
  { key: "feijao", label: "Feijão", category: "graos", synonyms: ["feijao", "feijao carioca", "feijao preto", "feijao cozido", "feijao branco", "feijao fradinho"] },
  // Laticínios
  { key: "leite_de_coco", label: "Leite de coco", category: "outros", synonyms: ["leite de coco"] },
  { key: "bebida_de_aveia", label: "Bebida vegetal de aveia", category: "bebidas", synonyms: ["leite de aveia", "bebida de aveia", "bebida vegetal de aveia"], allergens: ["gluten"] },
  { key: "bebida_de_soja", label: "Bebida vegetal de soja", category: "bebidas", synonyms: ["leite de soja", "bebida de soja", "bebida vegetal de soja"], allergens: ["soja"] },
  { key: "bebida_de_amendoas", label: "Bebida vegetal de amêndoas", category: "bebidas", synonyms: ["leite de amendoas", "leite de amendoa", "bebida de amendoas", "leite de castanha", "leite de castanhas", "bebida vegetal de amendoas"], allergens: ["castanhas"] },
  { key: "bebida_vegetal", label: "Bebida vegetal", category: "bebidas", synonyms: ["bebida vegetal", "leite vegetal"] },
  { key: "leite", label: "Leite", category: "laticinios", synonyms: ["leite", "leite integral", "leite desnatado", "leite semidesnatado", "leite sem lactose", "leite em po"], allergens: ["leite", "lactose"], animal: "laticinio" },
  { key: "iogurte", label: "Iogurte natural", category: "laticinios", synonyms: ["iogurte", "iogurte natural", "iogurte grego", "coalhada", "iogurte integral"], allergens: ["leite", "lactose"], animal: "laticinio" },
  { key: "queijo", label: "Queijo", category: "laticinios", synonyms: ["queijo", "mucarela", "mussarela", "queijo minas", "queijo prato", "queijo coalho", "parmesao", "ricota", "cottage", "queijo branco"], allergens: ["leite", "lactose"], animal: "laticinio" },
  { key: "requeijao", label: "Requeijão", category: "laticinios", synonyms: ["requeijao", "cream cheese", "requeijao light"], allergens: ["leite", "lactose"], animal: "laticinio" },
  { key: "manteiga", label: "Manteiga", category: "laticinios", synonyms: ["manteiga", "manteiga sem sal", "ghee"], allergens: ["leite", "lactose"], animal: "laticinio" },
  { key: "creme_de_leite", label: "Creme de leite", category: "laticinios", synonyms: ["creme de leite", "nata"], allergens: ["leite", "lactose"], animal: "laticinio" },
  // Grãos, massas e tubérculos
  { key: "arroz", label: "Arroz", category: "graos", synonyms: ["arroz", "arroz branco", "arroz integral", "arroz cozido", "arroz parboilizado"] },
  { key: "aveia", label: "Aveia em flocos", category: "graos", synonyms: ["aveia", "aveia em flocos", "farelo de aveia", "flocos de aveia", "aveia fina"], allergens: ["gluten"] },
  { key: "macarrao", label: "Macarrão", category: "graos", synonyms: ["macarrao", "espaguete", "penne", "parafuso", "massa", "talharim", "macarrao integral", "fusilli"], allergens: ["gluten"] },
  { key: "farinha_trigo", label: "Farinha de trigo", category: "graos", synonyms: ["farinha de trigo", "farinha"], allergens: ["gluten"] },
  { key: "tapioca", label: "Goma de tapioca", category: "graos", synonyms: ["tapioca", "goma de tapioca", "goma"] },
  { key: "cuscuz", label: "Flocão de milho", category: "graos", synonyms: ["flocao de milho", "flocao", "cuscuz", "farinha de milho flocada", "milharina"] },
  { key: "granola", label: "Granola", category: "graos", synonyms: ["granola"], allergens: ["gluten"] },
  { key: "milho", label: "Milho verde", category: "hortifruti", synonyms: ["milho", "milho verde", "milho em lata"] },
  { key: "batata", label: "Batata", category: "hortifruti", synonyms: ["batata", "batata inglesa", "batata asterix", "batata bolinha"] },
  { key: "batata_doce", label: "Batata-doce", category: "hortifruti", synonyms: ["batata doce", "batatadoce"] },
  { key: "mandioca", label: "Mandioca", category: "hortifruti", synonyms: ["mandioca", "aipim", "macaxeira"] },
  // Padaria
  { key: "pao", label: "Pão", category: "padaria", synonyms: ["pao", "pao frances", "pao de forma", "pao integral", "torrada", "pao de sal", "bisnaguinha", "pao caseiro"], allergens: ["gluten"] },
  { key: "tortilha", label: "Pão folha / wrap", category: "padaria", synonyms: ["rap10", "wrap", "tortilha", "pao folha", "pao sirio", "pao arabe"], allergens: ["gluten"] },
  // Frutas
  { key: "banana", label: "Banana", category: "hortifruti", synonyms: ["banana", "banana prata", "banana nanica", "banana da terra", "banana maca"] },
  { key: "maca", label: "Maçã", category: "hortifruti", synonyms: ["maca", "macas"] },
  { key: "morango", label: "Morango", category: "hortifruti", synonyms: ["morango", "morangos"] },
  { key: "mamao", label: "Mamão", category: "hortifruti", synonyms: ["mamao", "papaia", "mamao formosa", "mamao papaia"] },
  { key: "manga", label: "Manga", category: "hortifruti", synonyms: ["manga"] },
  { key: "laranja", label: "Laranja", category: "hortifruti", synonyms: ["laranja", "tangerina", "mexerica", "bergamota"] },
  { key: "abacate", label: "Abacate", category: "hortifruti", synonyms: ["abacate", "avocado"] },
  { key: "frutas_vermelhas", label: "Frutas vermelhas", category: "hortifruti", synonyms: ["frutas vermelhas", "mirtilo", "amora", "framboesa", "blueberry"] },
  { key: "uva_passa", label: "Uva-passa", category: "hortifruti", synonyms: ["uva passa", "passas", "uvas passas"] },
  { key: "limao", label: "Limão", category: "hortifruti", synonyms: ["limao", "lima", "limao taiti"] },
  // Legumes e verduras
  { key: "tomate", label: "Tomate", category: "hortifruti", synonyms: ["tomate", "tomate cereja", "tomate italiano"] },
  { key: "cebola", label: "Cebola", category: "hortifruti", synonyms: ["cebola", "cebola roxa"] },
  { key: "alho", label: "Alho", category: "hortifruti", synonyms: ["alho", "alho picado", "alho amassado"] },
  { key: "cenoura", label: "Cenoura", category: "hortifruti", synonyms: ["cenoura"] },
  { key: "abobrinha", label: "Abobrinha", category: "hortifruti", synonyms: ["abobrinha", "abobrinha italiana"] },
  { key: "brocolis", label: "Brócolis", category: "hortifruti", synonyms: ["brocolis", "brocolis ninja"] },
  { key: "espinafre", label: "Espinafre", category: "hortifruti", synonyms: ["espinafre"] },
  { key: "couve", label: "Couve", category: "hortifruti", synonyms: ["couve", "couve manteiga"] },
  { key: "folhas", label: "Folhas para salada", category: "hortifruti", synonyms: ["alface", "folhas", "mix de folhas", "rucula", "agriao", "acelga"] },
  { key: "pepino", label: "Pepino", category: "hortifruti", synonyms: ["pepino"] },
  { key: "pimentao", label: "Pimentão", category: "hortifruti", synonyms: ["pimentao"] },
  { key: "abobora", label: "Abóbora", category: "hortifruti", synonyms: ["abobora", "abobora cabotia", "cabotia", "moranga", "jerimum"] },
  { key: "beterraba", label: "Beterraba", category: "hortifruti", synonyms: ["beterraba"] },
  { key: "ervilha", label: "Ervilha", category: "hortifruti", synonyms: ["ervilha", "ervilha congelada", "ervilhas"] },
  { key: "cheiro_verde", label: "Cheiro-verde", category: "hortifruti", synonyms: ["cheiro verde", "salsinha", "cebolinha", "coentro", "salsa"] },
  { key: "cogumelo", label: "Cogumelos", category: "hortifruti", synonyms: ["cogumelo", "cogumelos", "champignon", "shimeji", "shitake"] },
  // Oleaginosas e sementes
  // Ampliação da biblioteca (dezembro de 2026): itens comuns e acessíveis no Brasil.
  { key: "carne_suina", label: "Carne suína", category: "proteinas", synonyms: ["carne suina", "lombo", "lombo suino", "pernil", "bisteca suina", "carne de porco"], animal: "carne" },
  { key: "berinjela", label: "Berinjela", category: "hortifruti", synonyms: ["berinjela", "beringela"] },
  { key: "repolho", label: "Repolho", category: "hortifruti", synonyms: ["repolho", "repolho roxo", "repolho verde"] },
  { key: "chuchu", label: "Chuchu", category: "hortifruti", synonyms: ["chuchu"] },
  { key: "quiabo", label: "Quiabo", category: "hortifruti", synonyms: ["quiabo"] },
  { key: "vagem", label: "Vagem", category: "hortifruti", synonyms: ["vagem", "vagens", "feijao vagem"] },
  { key: "inhame", label: "Inhame", category: "hortifruti", synonyms: ["inhame", "cara"] },
  { key: "abacaxi", label: "Abacaxi", category: "hortifruti", synonyms: ["abacaxi"] },
  { key: "melancia", label: "Melancia", category: "hortifruti", synonyms: ["melancia"] },
  { key: "goiaba", label: "Goiaba", category: "hortifruti", synonyms: ["goiaba", "goiabas"] },
  { key: "pera", label: "Pera", category: "hortifruti", synonyms: ["pera", "peras"] },
  { key: "maracuja", label: "Maracujá", category: "hortifruti", synonyms: ["maracuja", "polpa de maracuja"] },
  { key: "acai", label: "Polpa de açaí", category: "hortifruti", synonyms: ["acai", "polpa de acai"] },
  { key: "coco_ralado", label: "Coco ralado", category: "outros", synonyms: ["coco ralado", "coco"] },
  { key: "gengibre", label: "Gengibre", category: "temperos", synonyms: ["gengibre"] },
  { key: "vinagre", label: "Vinagre", category: "temperos", synonyms: ["vinagre", "vinagre de maca", "vinagre de vinho"] },
  { key: "paprica", label: "Páprica", category: "temperos", synonyms: ["paprica", "paprica doce", "paprica defumada", "colorau", "urucum"] },
  { key: "azeitona", label: "Azeitona", category: "outros", synonyms: ["azeitona", "azeitonas"] },
  { key: "fuba", label: "Fubá", category: "graos", synonyms: ["fuba", "fuba mimoso", "polenta"] },
  { key: "farinha_mandioca", label: "Farinha de mandioca", category: "graos", synonyms: ["farinha de mandioca", "farinha de mesa", "farinha biju", "farofa pronta"] },
  { key: "polvilho", label: "Polvilho", category: "graos", synonyms: ["polvilho", "polvilho doce", "polvilho azedo"] },
  { key: "amendoim", label: "Amendoim", category: "oleaginosas", synonyms: ["amendoim", "amendoim torrado"], allergens: ["amendoim"] },
  { key: "pasta_amendoim", label: "Pasta de amendoim", category: "oleaginosas", synonyms: ["pasta de amendoim", "manteiga de amendoim", "amendoim"], allergens: ["amendoim"] },
  { key: "castanhas", label: "Castanhas", category: "oleaginosas", synonyms: ["castanha", "castanhas", "castanha de caju", "castanha do para", "nozes", "amendoas", "mix de castanhas", "avela"], allergens: ["castanhas"] },
  { key: "chia", label: "Chia", category: "oleaginosas", synonyms: ["chia", "semente de chia"] },
  { key: "linhaca", label: "Linhaça", category: "oleaginosas", synonyms: ["linhaca", "farinha de linhaca"] },
  { key: "gergelim", label: "Gergelim", category: "oleaginosas", synonyms: ["gergelim", "tahine"], allergens: ["gergelim"] },
  // Outros
  { key: "mel", label: "Mel", category: "outros", synonyms: ["mel"], animal: "mel" },
  { key: "cacau", label: "Cacau em pó", category: "outros", synonyms: ["cacau", "cacau em po", "chocolate em po", "achocolatado"] },
  { key: "canela", label: "Canela", category: "temperos", synonyms: ["canela", "canela em po"] },
  { key: "geleia", label: "Geleia de fruta", category: "outros", synonyms: ["geleia", "geleia de fruta"] },
  { key: "molho_tomate", label: "Molho de tomate", category: "temperos", synonyms: ["molho de tomate", "extrato de tomate", "passata", "polpa de tomate", "tomate pelado"] },
  { key: "shoyu", label: "Shoyu", category: "temperos", synonyms: ["shoyu", "molho de soja"], allergens: ["soja", "gluten"] },
  { key: "fermento", label: "Fermento químico", category: "outros", synonyms: ["fermento", "fermento quimico", "fermento em po"] },
  { key: "curcuma", label: "Cúrcuma (açafrão-da-terra)", category: "temperos", synonyms: ["curcuma", "acafrao", "acafrao da terra"] },
  { key: "oregano", label: "Orégano", category: "temperos", synonyms: ["oregano"] },
  { key: "azeite", label: "Azeite ou óleo", category: "temperos", synonyms: ["azeite", "azeite de oliva", "oleo", "oleo de soja", "oleo de girassol"], staple: true },
  { key: "sal", label: "Sal", category: "temperos", synonyms: ["sal"], staple: true },
  { key: "agua", label: "Água", category: "bebidas", synonyms: ["agua"], staple: true },
  { key: "pimenta", label: "Pimenta-do-reino", category: "temperos", synonyms: ["pimenta", "pimenta do reino"], staple: true },
];

const BY_KEY = new Map(INGREDIENTS.map((i) => [i.key, i]));

/** Remove acentos, pontuação e espaços extras; tudo em minúsculas. */
export function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function singular(word: string): string {
  if (word.length >= 4 && word.endsWith("oes")) return word.slice(0, -3) + "ao";
  if (word.length >= 4 && word.endsWith("aes")) return word.slice(0, -3) + "ao";
  if (word.length > 3 && word.endsWith("s") && !word.endsWith("ss")) return word.slice(0, -1);
  return word;
}

const SYNONYM_INDEX: Array<{ phrase: string; key: string }> = INGREDIENTS.flatMap((i) =>
  i.synonyms.map((s) => ({ phrase: normalizeText(s), key: i.key })),
).sort((a, b) => b.phrase.length - a.phrase.length);

/**
 * Descobre a chave canônica de um texto livre. Procura primeiro a frase mais longa contida no
 * texto ("peito de frango desfiado" → frango), depois tenta a forma singular.
 */
export function resolveIngredientKey(text: string): string | null {
  const normalized = normalizeText(text);
  if (!normalized) return null;
  const variants = [normalized, normalized.split(" ").map(singular).join(" ")];
  for (const variant of variants) {
    const padded = ` ${variant} `;
    for (const { phrase, key } of SYNONYM_INDEX) {
      if (padded.includes(` ${phrase} `)) return key;
    }
  }
  return null;
}

export function ingredientInfo(key: string): IngredientInfo | undefined {
  return BY_KEY.get(key);
}

export function ingredientLabel(key: string): string {
  return BY_KEY.get(key)?.label ?? key.replace(/_/g, " ");
}

export function categoryForText(text: string): PantryCategory {
  const key = resolveIngredientKey(text);
  return (key && BY_KEY.get(key)?.category) || "outros";
}

/** Indica se a lista de ingredientes é compatível com o padrão alimentar escolhido. */
export function isDietCompatible(keys: string[], diet: DietaryPattern): boolean {
  const animals = keys.map((k) => BY_KEY.get(k)?.animal).filter(Boolean) as Animal[];
  switch (diet) {
    case "onivoro":
      return true;
    case "pescetariano":
      return !animals.includes("carne");
    case "vegetariano":
      return !animals.some((a) => a === "carne" || a === "peixe" || a === "frutos_do_mar");
    case "vegano":
      return animals.length === 0;
  }
}

/**
 * Palavras que indicam alérgenos em texto livre (usado para validar receitas criadas pela IA,
 * cujos ingredientes podem não estar no catálogo).
 */
export const ALLERGEN_KEYWORDS: Record<Allergen, string[]> = {
  gluten: ["trigo", "farinha de trigo", "pao", "macarrao", "massa", "aveia", "cevada", "centeio", "malte", "granola", "torrada", "biscoito", "bolacha", "cuscuz marroquino", "shoyu", "empanado", "rap10", "wrap", "tortilha de trigo", "seitan"],
  leite: ["leite", "queijo", "iogurte", "requeijao", "manteiga", "creme de leite", "nata", "coalhada", "whey", "ricota", "cottage", "mucarela", "mussarela", "parmesao", "cream cheese", "chantilly", "leite condensado"],
  lactose: ["leite", "queijo", "iogurte", "requeijao", "manteiga", "creme de leite", "nata", "coalhada", "ricota", "cottage", "mucarela", "mussarela", "cream cheese", "leite condensado"],
  ovo: ["ovo", "ovos", "clara", "gema", "maionese", "omelete"],
  amendoim: ["amendoim", "pasta de amendoim", "pacoca"],
  castanhas: ["castanha", "nozes", "noz", "amendoa", "avela", "pistache", "macadamia", "pecan"],
  soja: ["soja", "tofu", "shoyu", "edamame", "missô", "misso", "proteina de soja"],
  peixe: ["peixe", "atum", "sardinha", "salmao", "tilapia", "merluza", "bacalhau", "pescada", "anchova"],
  frutos_do_mar: ["camarao", "lula", "polvo", "marisco", "mexilhao", "ostra", "caranguejo", "siri", "lagosta"],
  gergelim: ["gergelim", "tahine", "tahini"],
};

const singularPhrase = (phrase: string) => phrase.split(" ").map(singular).join(" ");

/** Indicam versão de origem vegetal quando vêm logo depois da palavra ("leite de coco", "queijo vegano"). */
export const PLANT_QUALIFIERS = [
  "vegetal",
  "vegetais",
  "vegano",
  "vegana",
  "veganos",
  "veganas",
  "plant based",
  "de soja",
  "de aveia",
  "de amendoa",
  "de amendoas",
  "de coco",
  "de arroz",
  "de castanha",
  "de castanhas",
  "de caju",
  "de amendoim",
  "de grao de bico",
  "de ervilha",
  "de lentilha",
  "de feijao",
  "de cogumelo",
  "de cogumelos",
  "de jaca",
  "de cacau",
].map(normalizeText);
const PLANT_QUALIFIERS_SINGULAR = PLANT_QUALIFIERS.map(singularPhrase);

/** Expressões que citam um alimento sem ser comida (ex.: "papel-manteiga"). */
const NON_FOOD_PHRASES = ["papel manteiga"];

function stripNonFood(normalized: string): string {
  let out = ` ${normalized} `;
  for (const phrase of NON_FOOD_PHRASES) out = out.split(` ${phrase} `).join(" ");
  return out.trim();
}

/** Texto pronto para a busca, com espaços nas pontas: como está escrito e com as palavras no singular. */
type Haystack = { plain: string; singular: string };

function toHaystack(text: string): Haystack {
  const base = stripNonFood(normalizeText(text));
  return { plain: ` ${base} `, singular: ` ${singularPhrase(base)} ` };
}

/** Palavra procurada, entre espaços: como na lista, no plural e no singular. */
type Needle = { plain: string; plural: string; singular: string };

/**
 * As listas de palavras são fixas, e as telas de alimentação comparam milhares de nomes com elas a
 * cada visita: cada lista é preparada uma vez só. Nenhum texto de pessoa fica guardado aqui.
 */
const needlesByList = new WeakMap<string[], Needle[]>();

function toNeedles(words: string[]): Needle[] {
  let needles = needlesByList.get(words);
  if (!needles) {
    needles = words.map((word) => {
      const w = normalizeText(word);
      return { plain: ` ${w} `, plural: ` ${w}s `, singular: ` ${singularPhrase(w)} ` };
    });
    needlesByList.set(words, needles);
  }
  return needles;
}

/** Procura a palavra; com `qualifiers`, não conta a citação seguida de um deles ("carne de soja"). */
function cites(haystack: string, needle: string, qualifiers: string[] | null): boolean {
  for (let i = haystack.indexOf(needle); i !== -1; i = haystack.indexOf(needle, i + 1)) {
    if (!qualifiers) return true;
    const after = haystack.slice(i + needle.length);
    if (!qualifiers.some((q) => after.startsWith(`${q} `))) return true;
  }
  return false;
}

function haystackMentions(haystack: Haystack, words: string[], skipPlantBased: boolean): boolean {
  const qualifiers = skipPlantBased ? PLANT_QUALIFIERS : null;
  const singularQualifiers = skipPlantBased ? PLANT_QUALIFIERS_SINGULAR : null;
  return toNeedles(words).some(
    (n) => cites(haystack.plain, n.plain, qualifiers) || cites(haystack.plain, n.plural, qualifiers) || cites(haystack.singular, n.singular, singularQualifiers),
  );
}

/**
 * Indica se o texto cita alguma das palavras (também no plural ou singular). Com
 * `skipPlantBased`, ignora citações seguidas de qualificador vegetal ("carne de soja").
 */
export function textMentions(text: string, words: string[], options: { skipPlantBased?: boolean } = {}): boolean {
  return haystackMentions(toHaystack(text), words, Boolean(options.skipPlantBased));
}

export function detectAllergensInText(text: string): Allergen[] {
  const normalized = ` ${normalizeText(text)} `;
  const haystack = toHaystack(text);
  const found: Allergen[] = [];
  for (const [allergen, words] of Object.entries(ALLERGEN_KEYWORDS) as Array<[Allergen, string[]]>) {
    // "Leite de coco", "queijo vegano" etc. não são laticínios.
    const plantAware = allergen === "leite" || allergen === "lactose";
    if (haystackMentions(haystack, words, plantAware)) {
      // "sem lactose" / "sem gluten" anulam a detecção correspondente. Leite sem lactose
      // continua tendo proteína do leite, por isso não anula o alérgeno "leite" (APLV).
      if (allergen === "lactose" && normalized.includes(" sem lactose ")) continue;
      if (allergen === "gluten" && normalized.includes(" sem gluten ")) continue;
      found.push(allergen);
    }
  }
  return found;
}

/* Origem animal em texto livre (ingredientes fora do catálogo, substituições, receitas da IA). */
const MEAT_WORDS = ["carne", "frango", "bife", "porco", "suino", "lombo", "presunto", "bacon", "linguica", "salsicha", "peru", "mortadela", "salame", "calabresa", "costela", "picanha", "file mignon", "hamburguer", "almondega", "charque", "carne seca", "figado"];
const FISH_WORDS = ["peixe", "atum", "sardinha", "salmao", "tilapia", "merluza", "bacalhau", "pescada", "camarao", "lula", "polvo", "marisco", "anchova"];
const ANIMAL_PRODUCT_WORDS = ["ovo", "ovos", "clara", "gema", "leite", "queijo", "iogurte", "requeijao", "manteiga", "creme de leite", "nata", "mel", "whey", "ricota", "cottage", "mussarela", "mucarela", "parmesao", "gelatina", "maionese", "leite condensado"];
/** Indica se o texto cita ingrediente de origem animal incompatível com o padrão alimentar. */
export function violatesDiet(text: string, diet: DietaryPattern): boolean {
  if (diet === "onivoro") return false;
  const opts = { skipPlantBased: true };
  if (textMentions(text, MEAT_WORDS, opts)) return true;
  if (diet === "pescetariano") return false;
  if (textMentions(text, FISH_WORDS, opts)) return true;
  if (diet === "vegetariano") return false;
  return textMentions(text, ANIMAL_PRODUCT_WORDS, opts);
}
