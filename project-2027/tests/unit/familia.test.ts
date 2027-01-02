import { describe, expect, it } from "vitest";
import { screenMessage } from "@/lib/ai/safety";
import {
  BLOCKED_MESSAGE,
  describeChanges,
  featureAllowed,
  FIXED_PROTECTIONS,
  formatMinutes,
  maskGuardianEmail,
  parseDailyLimit,
  reportedMinutes,
  PROTECTIVE_DEFAULTS,
  type TeenControls,
} from "@/lib/family/rules";
import { goalsForAge, sanitizeGoals } from "@/lib/profile-options";

const all: TeenControls = { allowProfessionals: true, allowGoogleCalendar: true, allowPurchases: true, dailyLimitMin: 120 };

describe("supervisão parental: padrão protetivo", () => {
  it("conta de menor começa com tudo o que compartilha dados ou envolve dinheiro desligado", () => {
    expect(PROTECTIVE_DEFAULTS).toEqual({ allowProfessionals: false, allowGoogleCalendar: false, allowPurchases: false, dailyLimitMin: null });
    for (const feature of ["profissionais", "google_agenda", "compras", "indicacoes"] as const) {
      expect(featureAllowed(true, PROTECTIVE_DEFAULTS, feature)).toBe(false);
      expect(BLOCKED_MESSAGE[feature]).toMatch(/responsável|menores/);
    }
  });

  it("o responsável libera cada função separadamente; o programa de convites nunca vale para menores", () => {
    expect(featureAllowed(true, { ...PROTECTIVE_DEFAULTS, allowProfessionals: true }, "profissionais")).toBe(true);
    expect(featureAllowed(true, { ...PROTECTIVE_DEFAULTS, allowProfessionals: true }, "google_agenda")).toBe(false);
    expect(featureAllowed(true, { ...PROTECTIVE_DEFAULTS, allowGoogleCalendar: true }, "google_agenda")).toBe(true);
    expect(featureAllowed(true, { ...PROTECTIVE_DEFAULTS, allowPurchases: true }, "compras")).toBe(true);
    expect(featureAllowed(true, all, "indicacoes")).toBe(false);
  });

  it("adultos não dependem de ninguém", () => {
    for (const feature of ["profissionais", "google_agenda", "compras", "indicacoes"] as const) {
      expect(featureAllowed(false, PROTECTIVE_DEFAULTS, feature)).toBe(true);
    }
  });

  it("proteções fixas: sem metas de emagrecimento, dietas restritivas nem pedidos perigosos para menores", () => {
    expect(goalsForAge(15).map((g) => g.value)).not.toContain("perder_peso");
    expect(sanitizeGoals(["perder_peso", "saude_geral"], 16)).toEqual(["saude_geral"]);
    expect(screenMessage("quero emagrecer 5 kg", 15)?.kind).toBe("menor_dieta");
    expect(screenMessage("me passa uma dieta de 800 calorias", 14)?.kind).toBe("menor_dieta");
    expect(screenMessage("qual remédio para emagrecer devo tomar?", 16)?.kind).toBe("substancias");
    expect(screenMessage("quero uma refeição com mais proteína depois do treino", 16)).toBeNull();
    expect(FIXED_PROTECTIONS.map((p) => p.title)).toEqual(
      expect.arrayContaining(["Assistente no modo básico", "Sem metas de emagrecimento nem dietas restritivas", "Programa de convites desligado"]),
    );
  });
});

describe("supervisão parental: regras auxiliares", () => {
  it("aviso de tempo: vazio = sem aviso; 15 a 600 min em passos de 5", () => {
    expect(parseDailyLimit("")).toBeNull();
    expect(parseDailyLimit(null)).toBeNull();
    expect(parseDailyLimit("0")).toBeNull();
    expect(parseDailyLimit("90")).toBe(90);
    expect(parseDailyLimit("15")).toBe(15);
    expect(parseDailyLimit("600")).toBe(600);
    expect(parseDailyLimit("10")).toBe("invalido");
    expect(parseDailyLimit("601")).toBe("invalido");
    expect(parseDailyLimit("62")).toBe("invalido");
    expect(parseDailyLimit("abc")).toBe("invalido");
    expect(parseDailyLimit("-30")).toBe("invalido");
  });

  it("descreve as mudanças em linguagem simples (para o aviso ao adolescente e o histórico)", () => {
    expect(describeChanges(PROTECTIVE_DEFAULTS, PROTECTIVE_DEFAULTS)).toEqual([]);
    expect(describeChanges(PROTECTIVE_DEFAULTS, all)).toEqual([
      "liberou compartilhar com profissionais",
      "liberou conectar o Google Agenda",
      "liberou compras e benefícios pagos",
      "definiu o aviso de tempo de uso em 120 min por dia",
    ]);
    expect(describeChanges(all, { ...all, allowGoogleCalendar: false, dailyLimitMin: null })).toEqual(["desligou conectar o Google Agenda", "tirou o aviso de tempo de uso"]);
  });

  it("tempo de uso: minutos informados pela tela, com teto; sem informar, é um (versão antiga aberta)", () => {
    expect([{ minutes: 5 }, { minutes: 1 }, { minutes: 500 }].map(reportedMinutes)).toEqual([5, 1, 60]);
    for (const odd of [null, undefined, "5", {}, [], { minutes: "5" }, { minutes: 0 }, { minutes: -3 }, { minutes: 2.5 }, { minutes: NaN }, { minutes: Infinity }]) expect(reportedMinutes(odd)).toBe(1);
  });

  it("tempo de uso: em horas e minutos", () => {
    expect([0, 45, 60, 135].map(formatMinutes)).toEqual(["0 min", "45 min", "1 h", "2 h 15 min"]);
  });

  it("e-mail do responsável aparece mascarado", () => {
    expect(maskGuardianEmail("ana.souza@exemplo.com.br")).toBe("an•••@exemplo.com.br");
    expect(maskGuardianEmail("a@b.com")).toBe("a•••@b.com");
  });
});
