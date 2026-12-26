/**
 * Associa o nome digitado (ou lido de uma ficha importada) a um exercício conhecido: da biblioteca
 * do app (com demonstração) ou já criado pela pessoa. Sem correspondência segura, o nome vira um
 * exercício próprio da pessoa, exatamente como está na ficha da academia.
 */

export type MatchCandidate = { id: string; name: string };
export type MatchResult = { id: string; name: string; score: number } | null;

const STOP = new Set(["com", "de", "do", "da", "dos", "das", "na", "no", "nas", "nos", "em", "e", "a", "o", "as", "os", "para", "pra", "ao", "aos", "um", "uma", "se", "necessario", "assistencia", "opcao", "sem"]);

/** Sinônimos comuns nas fichas de academia (já sem acentos). */
const SYNONYMS: Record<string, string> = {
  halter: "halteres",
  halteres: "halteres",
  halt: "halteres",
  hlt: "halteres",
  dumbbell: "halteres",
  db: "halteres",
  cabo: "polia",
  cross: "polia",
  crossover: "polia",
  frente: "frontal",
  frontal: "frontal",
  pulley: "polia",
  maquina: "maquina",
  aparelho: "maquina",
  smith: "smith",
  livre: "livre",
  bb: "barra",
  sentada: "sentado",
  sentado: "sentado",
  deitada: "deitado",
  deitado: "deitado",
  "45o": "45",
  "45graus": "45",
  graus: "",
  panturrilhas: "panturrilha",
  gemeos: "panturrilha",
  agacho: "agachamento",
  abdominais: "abdominal",
  abdomen: "abdominal",
  biceps: "biceps",
  triceps: "triceps",
  remada: "remada",
  puxador: "puxada",
  pulldown: "puxada",
  leg: "leg",
  legpress: "leg press",
  "leg-press": "leg press",
  pelvica: "pelvica",
  "hip-thrust": "elevacao pelvica",
  hipthrust: "elevacao pelvica",
  stiff: "terra romeno",
  rdl: "terra romeno",
  peck: "peck",
  voador: "peck",
  supra: "crunch",
};

/** Equipamentos: se os dois nomes citam equipamentos diferentes, não são o mesmo exercício. */
const EQUIPMENT = new Set(["halteres", "barra", "polia", "maquina", "smith", "elastico", "kettlebell", "corda", "banco"]);

export function normalizeExerciseName(name: string): string[] {
  const text = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\bc\//g, "com ")
    .replace(/\bs\//g, "sem ")
    .replace(/°|º/g, "")
    .replace(/[^a-z0-9\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const out: string[] = [];
  for (const raw of text.split(" ")) {
    const mapped = SYNONYMS[raw] ?? raw;
    for (const token of mapped.split(" ")) {
      if (!token || STOP.has(token)) continue;
      out.push(token.length > 4 && token.endsWith("s") && !token.endsWith("es") ? token.slice(0, -1) : token);
    }
  }
  return out;
}

function score(a: string[], b: string[], uniqueContainer = false): number {
  if (a.length === 0 || b.length === 0) return 0;
  const A = new Set(a);
  const B = new Set(b);
  if ([...A].join(" ") === [...B].join(" ")) return 1;
  // O tipo do movimento (primeira palavra digitada: supino, remada, rosca...) precisa aparecer no outro nome.
  if (!B.has(a[0]!)) return 0;
  const shared = [...A].filter((t) => B.has(t)).length;
  let s = shared / new Set([...A, ...B]).size;
  const eqA = [...A].filter((t) => EQUIPMENT.has(t));
  const eqB = [...B].filter((t) => EQUIPMENT.has(t));
  if (eqA.length > 0 && eqB.length > 0 && !eqA.some((t) => eqB.includes(t))) s -= 0.4;
  // Tudo o que foi digitado está no nome conhecido (ex.: "Puxada frontal" → "Puxada frontal na polia").
  // Com uma palavra só, só vale quando um único exercício a contém ("Supino" sozinho é ambíguo).
  if ([...A].every((t) => B.has(t)) && (A.size >= 2 || uniqueContainer)) s = Math.max(s, 0.75);
  return s;
}

/** Melhor exercício para o nome (ou null): exige pontuação mínima para não trocar o exercício da ficha. */
export function matchExercise(name: string, candidates: MatchCandidate[], min = 0.6): MatchResult {
  const tokens = normalizeExerciseName(name);
  const normalized = candidates.map((c) => ({ c, t: normalizeExerciseName(c.name) }));
  const containers = normalized.filter(({ t }) => tokens.every((x) => t.includes(x))).length;
  let best: MatchResult = null;
  for (const { c, t } of normalized) {
    const s = score(tokens, t, containers === 1);
    if (s >= min && (!best || s > best.score)) best = { id: c.id, name: c.name, score: Math.round(s * 100) / 100 };
  }
  return best;
}

/** Grupo muscular provável de um exercício novo, pelo nome (para filtros e substituições). */
export function guessMuscleGroup(name: string): { muscleGroup: string; category: string } {
  // Os sinônimos ajudam ("voador" é peck deck), mas trocam palavras que dizem o grupo ("crossover").
  const plain = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const t = `${normalizeExerciseName(name).join(" ")} | ${plain}`;
  const has = (re: RegExp) => re.test(t);
  if (has(/esteira|bike|bicicleta|eliptic|corrida|caminhada|escada|transport|ergometr|spinning|pular corda|polichinelo|treadmill|running/)) return { muscleGroup: "cardio", category: "aerobico" };
  if (has(/alongamento/)) return { muscleGroup: "mobilidade", category: "alongamento" };
  if (has(/mobilidade|liberacao|rolo/)) return { muscleGroup: "mobilidade", category: "mobilidade" };
  if (has(/abdominal|prancha|crunch|obliquo|infra|canivete|dead bug|roda|russian|perdigueiro|plank|sit ?up/)) return { muscleGroup: "core", category: "core" };
  // "Tríceps coice" é de braço; "coice" sozinho, de glúteo.
  if (has(/tricep|bicep/) && !has(/femoral/)) return { muscleGroup: "bracos", category: "forca" };
  if (has(/gluteo|pelvica|abdutora|abducao|coice|ponte|kickback|quatro apoio|hip thrust/)) return { muscleGroup: "gluteos", category: "forca" };
  if (has(/agachamento|\bleg|extensora|flexora|hack|afundo|passada|avanco|panturrilha|terra romeno|adutora|aducao|bulgaro|sissy|cadeira|squat|lunge|calf/)) return { muscleGroup: "pernas", category: "forca" };
  if (has(/crucifixo inver|shoulder press|overhead press|lateral raise/)) return { muscleGroup: "ombros", category: "forca" };
  if (has(/supino|crucifixo|peck|peitoral|flexao|crossover|cross over|bench press|chest press|push ?up/)) return { muscleGroup: "peito", category: "forca" };
  if (has(/remada|puxada|barra fixa|pullover|serrote|levantamento terra|lombar|hiperextensao|deadlift|pull ?up|chin ?up|\brow\b/)) return { muscleGroup: "costas", category: "forca" };
  if (has(/desenvolvimento|elevacao lateral|elevacao frontal|arnold|face pull|encolhimento|crucifixo invertido|manguito/)) return { muscleGroup: "ombros", category: "forca" };
  if (has(/rosca|martelo|scott|testa|frances|antebraco|\bmerg|paralela|\bcurl\b|\bdips?\b/)) return { muscleGroup: "bracos", category: "forca" };
  return { muscleGroup: "corpo_todo", category: "forca" };
}

/** Repetições em tempo ("30s", "1min") indicam exercício medido por tempo. */
export function guessMeasure(reps: string[]): "reps" | "tempo" {
  return reps.length > 0 && reps.every((r) => /\d\s*(s|min|')$/i.test(r.trim())) ? "tempo" : "reps";
}
