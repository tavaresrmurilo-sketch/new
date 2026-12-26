import { weekdayShort } from "@/lib/dates";
import { ALLERGEN_LABEL, DIET_LABEL } from "@/lib/nutrition/ingredients";
import { ACTIVITIES, GOAL_LABEL, LEVEL_LABEL, PLACE_LABEL } from "@/lib/profile-options";

/** Respostas do passo a passo, como estão no formulário. */
export type WizardAnswers = {
  goals: string[];
  experienceLevel: string;
  trainingPlace: string;
  activities: string[];
  limitations: string;
  gymDays: string[];
  gymTime: string;
  gymDurationMin: string;
  wakeTime: string;
  sleepTime: string;
  dietaryPattern: string;
  allergies: string[];
  dislikes: string;
  likes: string;
};

export type SummaryLine = { step: number; label: string; text: string };

const and = new Intl.ListFormat("pt-BR", { style: "long", type: "conjunction" });
const split = (value: string) => value.split(",").map((v) => v.trim()).filter(Boolean);
const lower = (value: string) => value.charAt(0).toLowerCase() + value.slice(1);

/** "beterraba, quiabo, cebola e mais 4": o resumo cabe na tela; a lista inteira está na etapa. */
function short(items: string[], max = 3): string {
  const shown = items.map(lower);
  return shown.length <= max + 1 ? and.format(shown) : `${shown.slice(0, max).join(", ")} e mais ${shown.length - max}`;
}

/** Segunda primeiro, como no resto do app. */
const byWeek = (a: number, b: number) => ((a + 6) % 7) - ((b + 6) % 7);

/** O que a pessoa respondeu, em frases curtas, com a etapa de cada uma para poder mudar. */
export function summarizeAnswers(a: WizardAnswers): SummaryLine[] {
  const days = a.gymDays.map(Number).sort(byWeek).map((d) => weekdayShort(d).toLowerCase());
  const activities = a.activities.map((v) => ACTIVITIES.find((o) => o.value === v)?.label ?? v);
  const allergies = a.allergies.map((v) => (ALLERGEN_LABEL as Record<string, string>)[v] ?? v);
  const diet = ((DIET_LABEL as Record<string, string>)[a.dietaryPattern] ?? "").split(" (")[0]!;
  const dislikes = split(a.dislikes);
  const likes = split(a.likes);
  return [
    { step: 0, label: "Objetivos", text: a.goals.length ? and.format(a.goals.map((g) => GOAL_LABEL[g] ?? g)) : "Nenhum por enquanto" },
    {
      step: 1,
      label: "Atividade",
      text: [`${PLACE_LABEL[a.trainingPlace] ?? "Academia"}, nível ${(LEVEL_LABEL[a.experienceLevel] ?? "Iniciante").toLowerCase()}`, activities.length ? short(activities) : "", a.limitations.trim() ? "com cuidados anotados" : ""].filter(Boolean).join(" · "),
    },
    { step: 2, label: "Treinos", text: days.length ? `${and.format(days)}, às ${a.gymTime} · ${a.gymDurationMin} min` : "Sem dias marcados: o app não lembra de treinar" },
    { step: 2, label: "Sono", text: `Dormir às ${a.sleepTime} e acordar às ${a.wakeTime}` },
    {
      step: 3,
      label: "Alimentação",
      text: [diet, allergies.length ? `alergia: ${short(allergies)}` : "", dislikes.length ? `sem ${short(dislikes)}` : "", likes.length ? `prefere ${short(likes)}` : ""].filter(Boolean).join(" · "),
    },
  ];
}
