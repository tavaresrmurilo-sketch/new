import type { RecipeIngredient } from "@/lib/db/schema";
import { normalizeText } from "./ingredients";

/**
 * Identidade visual de uma receita sem foto: um ícone do tipo de prato e um tom discreto pela
 * refeição. É deduzida do título e dos ingredientes, então vale para receitas próprias e da IA.
 */
export type RecipeIcon =
  | "ice-cream"
  | "cookie"
  | "popcorn"
  | "drink"
  | "coffee"
  | "milk"
  | "soup"
  | "salad"
  | "sandwich"
  | "pizza"
  | "egg"
  | "fish"
  | "chicken"
  | "beef"
  | "pork"
  | "bean"
  | "grain"
  | "banana"
  | "berry"
  | "citrus"
  | "apple"
  | "nut"
  | "vegetable"
  | "pot"
  | "dish";

export type RecipeTone = "warm" | "fresh" | "cool";

/**
 * Palavras do título. Vale a que aparece primeiro no título (em português o prato vem antes:
 * "Maçã com pasta de amendoim", "Wrap de frango"); no empate, a expressão mais longa.
 */
const TITLE_RULES: Array<[RecipeIcon, string[]]> = [
  ["ice-cream", ["sorvete", "picole", "acai na tigela"]],
  ["cookie", ["docinho", "brigadeiro", "bolo", "bolinho de chuva", "bolinho de caneca", "bolinho de banana", "cookie", "cookies", "biscoito", "pudim", "mousse", "doce de", "sobremesa"]],
  ["popcorn", ["pipoca"]],
  ["drink", ["vitamina", "suco", "smoothie", "shake", "batida", "limonada", "agua aromatizada"]],
  ["coffee", ["cafe com", "cafe preto", "cappuccino"]],
  ["milk", ["leite morno", "chocolate quente", "iogurte"]],
  ["soup", ["sopa", "caldo", "canja", "creme de abobora", "creme de legumes", "creme de ervilha", "creme de mandioquinha", "mingau", "arroz doce", "angu", "polenta", "pure"]],
  ["salad", ["salada", "vinagrete", "salpicao", "tabule", "ceviche"]],
  ["pizza", ["pizza", "pizzinha"]],
  ["sandwich", ["sanduiche", "wrap", "torrada", "pao ", "pao de", "misto", "bauru", "hamburguer", "crepioca", "tapioca", "panqueca", "beiju", "polvilho"]],
  ["fish", ["peixe", "atum", "sardinha", "tilapia", "salmao", "merluza", "pescada", "camarao", "moqueca", "bacalhau"]],
  ["chicken", ["frango", "galinha", "galinhada", "sobrecoxa"]],
  ["pork", ["porco", "suino", "suina", "lombo", "pernil", "linguica", "bisteca"]],
  ["beef", ["carne", "bife", "boi", "picadinho", "almondega", "patinho", "acem", "musculo"]],
  ["egg", ["ovo", "ovos", "omelete", "fritada", "shakshuka"]],
  ["bean", ["feijao", "feijoada", "baiao", "lentilha", "grao de bico", "ervilha", "falafel", "homus", "tutu"]],
  ["grain", ["cuscuz", "aveia", "granola", "overnight", "arroz", "fuba", "broa", "milho", "quinoa", "macarrao", "farofa", "risoto"]],
  ["banana", ["banana"]],
  ["berry", ["morango", "frutas vermelhas", "amora", "mirtilo", "acai"]],
  ["citrus", ["laranja", "limao", "maracuja", "abacaxi", "manga", "melancia", "mamao", "goiaba"]],
  ["apple", ["maca", "pera", "uva", "fruta", "frutas"]],
  ["nut", ["castanhas", "castanha", "amendoim", "mix de", "nozes"]],
  ["vegetable", ["legume", "legumes", "abobrinha", "cenoura", "chuchu", "quiabo", "berinjela", "vagem", "couve", "brocolis", "repolho", "beterraba", "inhame", "batata", "mandioca", "abobora", "chips"]],
  ["pot", ["refogado", "ensopado", "cozido", "panela", "guisado", "assado", "torta", "quiche", "parmegiana", "estrogonofe", "escondidinho"]],
  ["dish", ["prato feito"]],
];

/** Ingrediente principal → ícone, quando o título não diz o tipo de prato. */
const INGREDIENT_RULES: Array<[RecipeIcon, string[]]> = [
  ["fish", ["peixe", "atum", "sardinha", "camarao"]],
  ["chicken", ["frango"]],
  ["beef", ["carne_bovina", "carne_moida"]],
  ["pork", ["carne_suina"]],
  ["egg", ["ovo"]],
  ["bean", ["feijao", "lentilha", "grao_de_bico", "ervilha", "tofu", "proteina_de_soja"]],
  ["milk", ["iogurte", "leite"]],
  ["grain", ["aveia", "granola", "cuscuz", "arroz", "macarrao", "fuba", "tapioca"]],
  ["banana", ["banana"]],
  ["berry", ["morango", "frutas_vermelhas", "acai"]],
  ["citrus", ["laranja", "limao", "maracuja", "abacaxi", "manga", "melancia", "mamao", "goiaba"]],
  ["apple", ["maca", "pera"]],
  ["nut", ["castanhas", "amendoim", "pasta_amendoim"]],
];

const WARM_SLOTS = new Set(["cafe_da_manha", "lanche_manha", "lanche_tarde"]);
const COOL_SLOTS = new Set(["pre_treino", "pos_treino", "ceia"]);

export function recipeVisual(recipe: { title: string; slots: readonly string[]; ingredients: RecipeIngredient[] }): { icon: RecipeIcon; tone: RecipeTone } {
  const title = ` ${normalizeText(recipe.title)} `;
  let icon: RecipeIcon | null = null;
  let best = { at: Infinity, length: 0 };
  for (const [candidate, words] of TITLE_RULES) {
    for (const word of words) {
      const at = title.indexOf(` ${word.trim()} `);
      if (at < 0) continue;
      if (at < best.at || (at === best.at && word.length > best.length)) {
        best = { at, length: word.length };
        icon = candidate;
      }
    }
  }
  if (!icon) {
    const keys = recipe.ingredients.filter((i) => !i.optional).map((i) => i.key);
    icon = INGREDIENT_RULES.find(([, ks]) => ks.some((k) => keys.includes(k)))?.[0] ?? "dish";
  }
  const first = recipe.slots[0] ?? "";
  const tone: RecipeTone = WARM_SLOTS.has(first) ? "warm" : COOL_SLOTS.has(first) ? "cool" : "fresh";
  return { icon, tone };
}
