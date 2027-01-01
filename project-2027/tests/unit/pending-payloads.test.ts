import { describe, expect, it } from "vitest";
import { PAYLOADS } from "@/lib/ai/pending";

describe("propostas do assistente (validadas de novo antes de executar)", () => {
  it("tarefa", () => {
    expect(PAYLOADS.tarefa.safeParse({ title: "Estudar", dueDate: "2026-12-06", dueTime: "15:00", priority: 2, category: "escola", notes: null }).success).toBe(true);
    // Propostas criadas antes da repetição continuam válidas e não repetem.
    expect(PAYLOADS.tarefa.parse({ title: "Estudar", dueDate: "2026-12-06", dueTime: "15:00", priority: 2, category: "escola", notes: null }).repeat).toBe("none");
    expect(PAYLOADS.tarefa.safeParse({ title: "Estudar", dueDate: "2026-12-06", dueTime: null, priority: 2, category: "escola", notes: null, repeat: "yearly" }).success).toBe(false);
    expect(PAYLOADS.tarefa.safeParse({ title: "Estudar", dueDate: "06/12", dueTime: null, priority: 2, category: "escola", notes: null }).success).toBe(false);
    expect(PAYLOADS.tarefa.safeParse({ title: "E", dueDate: null, dueTime: null, priority: 2, category: "x", notes: null }).success).toBe(false);
  });

  it("compromisso exige data válida e horário HH:MM", () => {
    expect(PAYLOADS.compromisso.safeParse({ title: "Fisioterapia", date: "2026-12-10", startTime: "09:00", endTime: "10:00", category: "saude", location: null, notes: null }).success).toBe(true);
    expect(PAYLOADS.compromisso.safeParse({ title: "Fisioterapia", date: "2026-12-10", startTime: "9h", endTime: null, category: "saude", location: null, notes: null }).success).toBe(false);
    // Cartões abertos antes da repetição continuam valendo, uma vez só.
    expect(PAYLOADS.compromisso.parse({ title: "Fisioterapia", date: "2026-12-10", startTime: "09:00", endTime: null, category: "saude", location: null, notes: null }).repeat).toBe("none");
  });

  it("compras e geladeira têm limites", () => {
    expect(PAYLOADS.compras.safeParse({ items: [] }).success).toBe(false);
    expect(PAYLOADS.compras.safeParse({ items: [{ name: "Banana", quantity: "1 dúzia" }] }).success).toBe(true);
    expect(PAYLOADS.geladeira.safeParse({ items: Array.from({ length: 31 }, (_, i) => `item ${i}`) }).success).toBe(false);
  });

  it("descanso só total ou ativo", () => {
    expect(PAYLOADS.descanso.safeParse({ date: "2026-12-13", type: "ativo", notes: null }).success).toBe(true);
    expect(PAYLOADS.descanso.safeParse({ date: "2026-12-13", type: "parcial", notes: null }).success).toBe(false);
  });
});
