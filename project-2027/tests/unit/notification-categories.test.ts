import { describe, expect, it } from "vitest";
import { categoryOfTag, isNotificationCategory, isSummaryItem, notificationIdFromPath, openPath, safeAppPath } from "@/lib/notification-categories";

describe("categorias da central de notificações", () => {
  it("cada lembrete vai para a categoria do seu grupo nos ajustes", () => {
    const cases: Array<[string | null, string]> = [
      ["academia", "treino"],
      ["movimento", "treino"],
      ["alongamento", "treino"],
      ["refeicao", "alimentacao"],
      ["agua", "hidratacao"],
      ["sono", "sono"],
      ["checkin", "sono"],
      ["recuperacao", "sono"],
      ["habitos", "habitos"],
      ["evento-1a2b", "agenda"],
      ["tarefa-9z", "agenda"],
      ["resumo", "resumos"],
      ["revisao", "resumos"],
      ["convite", "convites"],
      ["comunicado", "comunicados"],
      ["teste", "sistema"],
      [null, "sistema"],
    ];
    for (const [tag, category] of cases) expect(categoryOfTag(tag), String(tag)).toBe(category);
    expect(isNotificationCategory("hidratacao")).toBe(true);
    expect(isNotificationCategory("toString")).toBe(false);
    expect(isSummaryItem("agua")).toBe(true);
    expect(isSummaryItem("qualquer")).toBe(false);
  });

  it("links só para telas do próprio app", () => {
    expect(safeAppPath("/hoje#habitos")).toBe("/hoje#habitos");
    expect(safeAppPath("/agenda?d=2026-12-16")).toBe("/agenda?d=2026-12-16");
    for (const bad of ["//golpe.example", "https://golpe.example", "/\\golpe.example", "javascript:alert(1)", "", null, undefined, "/com espaço"]) {
      expect(safeAppPath(bad as string), String(bad)).toBe("/hoje");
    }
  });

  it("link de abertura de um aviso: ida e volta", () => {
    const id = "0b7d6c1e-2f3a-4b5c-8d9e-0f1a2b3c4d5e";
    expect(openPath(id)).toBe(`/notificacoes/abrir/${id}`);
    expect(notificationIdFromPath(openPath(id))).toBe(id);
    expect(notificationIdFromPath("/notificacoes/abrir/123")).toBeNull();
    expect(notificationIdFromPath("/recuperacao/mobilidade")).toBeNull();
  });
});
