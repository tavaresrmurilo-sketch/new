import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { LEGACY_HABITS, LEGACY_PLAN_FOCUS, LEGACY_RETURN_LABELS, legacyHabitReplacement, PERSONAL_TERMS } from "@/lib/legacy-content";
import { GOALS, starterHabits } from "@/lib/profile-options";
import { PLAN_TEMPLATES } from "@/lib/training/templates";

const SRC = path.resolve(import.meta.dirname, "../../src");

function filesUnder(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return filesUnder(full);
    return /\.(ts|tsx)$/.test(e.name) ? [full] : [];
  });
}

describe("conteúdo padrão universal (regressão: 'Visualização dos saltos')", () => {
  it("nenhum arquivo do app contém termos da versão pessoal (só a lista de itens antigos)", () => {
    const offenders = filesUnder(SRC)
      .filter((f) => !f.endsWith(path.join("lib", "legacy-content.ts")))
      .filter((f) => PERSONAL_TERMS.test(fs.readFileSync(f, "utf8")))
      .map((f) => path.relative(SRC, f));
    expect(offenders).toEqual([]);
  });

  it("hábitos iniciais de qualquer combinação de objetivos são universais", () => {
    const goals = GOALS.map((g) => g.value);
    const combos = [[], ...goals.map((g) => [g]), goals];
    for (const combo of combos) {
      for (const habit of starterHabits(combo)) {
        expect(habit.name).not.toMatch(PERSONAL_TERMS);
        expect(LEGACY_HABITS[habit.name]).toBeUndefined();
      }
    }
  });

  it("fichas prontas não usam o foco antigo", () => {
    for (const t of PLAN_TEMPLATES) {
      expect(LEGACY_PLAN_FOCUS[t.focus]).toBeUndefined();
      expect(`${t.name} ${t.focus} ${t.notes}`).not.toMatch(PERSONAL_TERMS);
    }
  });

  it("as trocas sugeridas para contas antigas são universais", () => {
    expect(legacyHabitReplacement("Visualização dos saltos")).toEqual({ name: "Respiração e foco (5 min)", icon: "brain" });
    expect(legacyHabitReplacement("Beber água")).toBeNull();
    for (const to of [...Object.values(LEGACY_HABITS).map((h) => h.name), ...Object.values(LEGACY_PLAN_FOCUS), ...Object.values(LEGACY_RETURN_LABELS)]) {
      expect(to).not.toMatch(PERSONAL_TERMS);
    }
    // Os termos antigos são reconhecidos (a lista protege contra regressões).
    expect("Visualização dos saltos").toMatch(PERSONAL_TERMS);
    expect("Retorno aos treinos na piscina").toMatch(PERSONAL_TERMS);
  });
});
