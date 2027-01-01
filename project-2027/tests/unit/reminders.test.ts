import { describe, expect, it } from "vitest";
import { DEFAULT_NOTIFICATION_PREFS } from "@/lib/profile-defaults";
import type { SummaryItem } from "@/lib/db/schema";
import { applyDailyCap, computeReminders, inQuietHours, selectDue, summaryMinutes, withinAwakeWindow, type ReminderInput } from "@/lib/reminders";

const input = (patch: Partial<ReminderInput> = {}): ReminderInput => ({
  date: "2026-12-07",
  prefs: { ...DEFAULT_NOTIFICATION_PREFS },
  wakeTime: "07:00",
  sleepTime: "22:30",
  gymTime: "16:00",
  gymDay: true,
  restDay: false,
  sessionDone: false,
  planName: "Ficha A",
  items: [
    { kind: "refeicao", key: "meal:2026-12-07:almoco", title: "Almoço", start: "12:30", allDay: false, slot: "almoco", meta: "Arroz com frango" },
    { kind: "refeicao", key: "meal:2026-12-07:jantar", title: "Jantar", start: "19:30", allDay: false, slot: "jantar", done: true },
    { kind: "evento", key: "ev:1:2026-12-07", title: "Dentista", start: "10:00", allDay: false, sourceId: "e1", leadMinutes: 45, location: "Centro" },
    { kind: "tarefa", key: "task:t1", title: "Estudar matemática", start: "15:00", allDay: false, sourceId: "t1" },
    { kind: "evento", key: "ev:2:2026-12-07", title: "Aniversário", start: null, allDay: true, sourceId: "e2" },
  ],
  untimedTaskCount: 2,
  hydrationMl: 0,
  hydrationGoalMl: 2000,
  hasCheckin: false,
  hasSleepLog: false,
  ...patch,
});

const byKey = (list: ReturnType<typeof computeReminders>) => new Map(list.map((r) => [r.key, r]));

describe("lembretes do dia", () => {
  it("monta resumo, check-in, academia, refeições, compromissos, tarefas e sono nos horários certos", () => {
    const r = byKey(computeReminders(input()));
    expect(r.get("resumo:2026-12-07")?.at).toBe(7 * 60 + 5);
    expect(r.get("resumo:2026-12-07")?.body).toBe("Hoje: academia às 16:00 (Ficha A), 2 compromissos, 3 tarefas.");
    expect(r.get("checkin:2026-12-07")?.at).toBe(7 * 60 + 30);
    expect(r.get("academia:2026-12-07")?.at).toBe(15 * 60); // 60 min antes
    expect(r.get("refeicao:almoco:2026-12-07")?.body).toBe("Planejado: Arroz com frango.");
    expect(r.has("refeicao:jantar:2026-12-07")).toBe(false); // já feita
    expect(r.get("evento:e1:2026-12-07")?.at).toBe(10 * 60 - 45);
    expect(r.get("tarefa:t1:2026-12-07")?.at).toBe(15 * 60);
    expect(r.get("sono:2026-12-07")?.at).toBe(22 * 60); // 30 min antes de 22:30
  });

  it("ficha do dia com horário próprio: o lembrete usa esse horário e abre direto a ficha", () => {
    const r = byKey(computeReminders(input({ planId: "8f0f0d4e-1111-4222-8333-944455556666", planTime: "18:30" })));
    const gym = r.get("academia:2026-12-07")!;
    expect(gym.at).toBe(17 * 60 + 30); // 60 min antes das 18:30
    expect(gym.title).toBe("Academia às 18:30");
    expect(gym.url).toBe("/treino/abrir/8f0f0d4e-1111-4222-8333-944455556666");
    expect(r.get("resumo:2026-12-07")?.body).toContain("academia às 18:30 (Ficha A)");
    // Sem ficha do dia: vai para a tela de treino, no horário do perfil.
    const plain = byKey(computeReminders(input())).get("academia:2026-12-07")!;
    expect(plain.url).toBe("/treino");
    expect(plain.title).toBe("Academia às 16:00");
  });

  it("não lembra da academia em dia de descanso nem depois do treino feito", () => {
    expect(byKey(computeReminders(input({ restDay: true }))).has("academia:2026-12-07")).toBe(false);
    expect(byKey(computeReminders(input({ sessionDone: true }))).has("academia:2026-12-07")).toBe(false);
  });

  it("respeita as preferências desligadas e o check-in já feito", () => {
    const prefs = { ...DEFAULT_NOTIFICATION_PREFS, meals: false, hydration: false, sleep: false, tasks: false };
    const keys = computeReminders(input({ prefs, hasCheckin: true })).map((r) => r.key);
    expect(keys.some((k) => k.startsWith("refeicao:") || k.startsWith("agua:") || k.startsWith("sono:") || k.startsWith("tarefa:") || k.startsWith("checkin:"))).toBe(false);
  });

  it("água só quando estiver abaixo do ritmo da meta", () => {
    const behind = computeReminders(input({ hydrationMl: 0 })).filter((r) => r.key.startsWith("agua:"));
    expect(behind.length).toBeGreaterThan(3);
    expect(behind[0].at).toBe(7 * 60 + 90);
    expect(computeReminders(input({ hydrationMl: 2000 })).some((r) => r.key.startsWith("agua:"))).toBe(false);
  });

  it("lembretes do app só com a pessoa acordada; a tarefa e o compromisso que ela marcou avisam a qualquer hora", () => {
    const list = computeReminders(
      input({
        items: [
          { kind: "tarefa", key: "task:x", title: "Remédio", start: "05:00", allDay: false, sourceId: "x" },
          { kind: "evento", key: "ev:v", title: "Voo", start: "23:50", allDay: false, sourceId: "v" },
          { kind: "refeicao", key: "meal:2026-12-07:ceia", title: "Ceia", start: "23:30", allDay: false, slot: "ceia" },
        ],
      }),
    );
    expect(byKey(list).get("tarefa:x:2026-12-07")?.at).toBe(5 * 60);
    expect(byKey(list).get("evento:v:2026-12-07")?.at).toBe(23 * 60 + 20);
    const fromApp = list.filter((r) => !r.essential);
    expect(fromApp.length).toBeGreaterThan(3);
    expect(fromApp.every((r) => r.at >= 7 * 60 && r.at <= 22 * 60 + 30)).toBe(true);
  });

  it("aviso que cai no dia anterior: “1 dia antes” e compromisso logo depois da meia-noite", () => {
    const event = (id: string, start: string, leadMinutes: number | null) => ({ kind: "evento", key: `ev:${id}`, title: id, start, allDay: false, sourceId: id, leadMinutes }) as const;
    const r = byKey(computeReminders(input({ items: [], tomorrowEvents: [event("prova", "15:00", 1440), event("virada", "00:10", 30), event("aula", "10:00", 60)] })));
    expect(r.get("evento:prova:2026-12-08")).toMatchObject({ at: 15 * 60, body: "Amanhã, às 15:00", url: "/agenda?d=2026-12-08", essential: true });
    expect(r.get("evento:virada:2026-12-08")?.at).toBe(23 * 60 + 40);
    expect(r.has("evento:aula:2026-12-08")).toBe(false); // avisa no próprio dia
    expect(r.get("resumo:2026-12-07")?.body).not.toContain("compromisso"); // o resumo é só de hoje
    // No dia seguinte, o mesmo compromisso não avisa de novo.
    const next = byKey(computeReminders(input({ date: "2026-12-08", items: [event("prova", "15:00", 1440), event("virada", "00:10", 30)] })));
    expect(next.has("evento:prova:2026-12-08")).toBe(false);
    expect(selectDue([...next.values()], 10).map((x) => x.key)).not.toContain("evento:virada:2026-12-08");
  });

  it("sem escolha, o compromisso avisa 30 min antes; “Sem lembrete” não avisa", () => {
    const event = (leadMinutes: number | null) => ({ kind: "evento", key: "ev:a", title: "Aula", start: "10:00", allDay: false, sourceId: "a", leadMinutes }) as const;
    expect(byKey(computeReminders(input({ items: [event(null)] }))).get("evento:a:2026-12-07")?.at).toBe(9 * 60 + 30);
    expect(byKey(computeReminders(input({ items: [event(-1)] }))).has("evento:a:2026-12-07")).toBe(false);
  });

  it("seleciona os lembretes dentro da janela (até 8 min antes, até 20 min depois)", () => {
    const list = computeReminders(input());
    const due = selectDue(list, 15 * 60 + 5).map((r) => r.key);
    expect(due).toContain("academia:2026-12-07");
    expect(due).toContain("tarefa:t1:2026-12-07");
    expect(due).not.toContain("resumo:2026-12-07");
    // 15:00 entra a partir das 14:52 e fica na janela até 15:19.
    expect(selectDue(list, 14 * 60 + 51).map((r) => r.key)).not.toContain("academia:2026-12-07");
    expect(selectDue(list, 14 * 60 + 52).map((r) => r.key)).toContain("academia:2026-12-07");
    expect(selectDue(list, 15 * 60 + 19).map((r) => r.key)).toContain("academia:2026-12-07");
    expect(selectDue(list, 15 * 60 + 20).map((r) => r.key)).not.toContain("academia:2026-12-07");
  });

  it("agendador a cada 15 min (07, 22, 37, 52): todo lembrete sai, no máximo 8 min antes ou 7 min depois", () => {
    const list = computeReminders(
      input({
        sleepTime: "23:59",
        items: [
          { kind: "tarefa", key: "task:a", title: "Cedo", start: "07:01", allDay: false, sourceId: "a" },
          { kind: "tarefa", key: "task:b", title: "Meio", start: "12:44", allDay: false, sourceId: "b" },
          { kind: "tarefa", key: "task:c", title: "Tarde da noite", start: "23:59", allDay: false, sourceId: "c" },
        ],
      }),
    );
    expect(list.length).toBeGreaterThan(5);
    const runs: number[] = [];
    for (let h = 0; h < 24; h++) for (const m of [7, 22, 37, 52]) runs.push(h * 60 + m);
    const sent = new Map<string, number>();
    for (const now of runs) for (const r of selectDue(list, now)) if (!sent.has(r.key)) sent.set(r.key, now);
    for (const r of list) {
      const at = sent.get(r.key);
      expect(at, r.key).toBeDefined();
      expect(at! - r.at, r.key).toBeGreaterThanOrEqual(-8);
      expect(at! - r.at, r.key).toBeLessThanOrEqual(7);
    }
  });

  it("treino com o nome certo conforme o local e sono conforme a faixa etária", () => {
    const home = byKey(computeReminders(input({ trainingPlace: "casa" })));
    expect(home.get("academia:2026-12-07")?.title).toBe("Treino em casa às 16:00");
    expect(home.get("resumo:2026-12-07")?.body).toContain("treino em casa às 16:00 (Ficha A)");
    expect(byKey(computeReminders(input())).get("academia:2026-12-07")?.title).toBe("Academia às 16:00");
    expect(byKey(computeReminders(input())).get("sono:2026-12-07")?.body).toContain("de 7 a 9 h de sono");
    expect(byKey(computeReminders(input({ sleepRange: { min: 8, max: 10 } }))).get("sono:2026-12-07")?.body).toContain("de 8 a 10 h de sono");
  });

  it("alongamento no horário escolhido, só se ainda não alongou hoje", () => {
    const prefs = { ...DEFAULT_NOTIFICATION_PREFS, stretch: true, stretchTime: "21:00" };
    expect(byKey(computeReminders(input({ prefs }))).get("alongamento:2026-12-07")?.at).toBe(21 * 60);
    expect(byKey(computeReminders(input({ prefs, stretchDone: true }))).has("alongamento:2026-12-07")).toBe(false);
    expect(byKey(computeReminders(input({ prefs: { ...prefs, stretch: false } }))).has("alongamento:2026-12-07")).toBe(false);
  });

  it("hábitos: só quando há hábitos de hoje por marcar, com os nomes", () => {
    const prefs = { ...DEFAULT_NOTIFICATION_PREFS, habits: true, habitsTime: "20:00" };
    const one = byKey(computeReminders(input({ prefs, pendingHabits: ["Ler 10 páginas"] }))).get("habitos:2026-12-07");
    expect(one?.title).toBe("Falta 1 hábito hoje");
    expect(one?.body).toBe("Ler 10 páginas. Ainda dá tempo, marque quando concluir.");
    expect(one?.at).toBe(20 * 60);
    const many = byKey(computeReminders(input({ prefs, pendingHabits: ["Água", "Leitura", "Meditar", "Frutas"] }))).get("habitos:2026-12-07");
    expect(many?.title).toBe("Faltam 4 hábitos hoje");
    expect(many?.body).toContain("Água, Leitura, Meditar e mais 1");
    expect(byKey(computeReminders(input({ prefs, pendingHabits: ["Água", "Leitura"] }))).get("habitos:2026-12-07")?.body).toContain("Água e Leitura");
    expect(byKey(computeReminders(input({ prefs, pendingHabits: [] }))).has("habitos:2026-12-07")).toBe(false);
  });

  it("movimento só em dia sem treino que não seja descanso marcado", () => {
    const prefs = { ...DEFAULT_NOTIFICATION_PREFS, movement: true, movementTime: "18:00" };
    expect(byKey(computeReminders(input({ prefs, gymDay: false }))).get("movimento:2026-12-07")?.at).toBe(18 * 60);
    expect(byKey(computeReminders(input({ prefs, gymDay: true }))).has("movimento:2026-12-07")).toBe(false);
    expect(byKey(computeReminders(input({ prefs, gymDay: false, restDay: true }))).has("movimento:2026-12-07")).toBe(false);
    expect(byKey(computeReminders(input({ prefs: { ...prefs, movement: false }, gymDay: false }))).has("movimento:2026-12-07")).toBe(false);
  });

  it("o executor pula contas fora do horário acordado (com a tolerância da janela)", () => {
    const profile = { timezone: "America/Sao_Paulo", wakeTime: "07:00", sleepTime: "22:30" };
    // 10:00 UTC = 07:00 em São Paulo (UTC-3)
    expect(withinAwakeWindow(profile, new Date("2026-12-07T10:00:00Z"))).toBe(true);
    expect(withinAwakeWindow(profile, new Date("2026-12-07T09:53:00Z"))).toBe(true); // 06:53 (8 min antes)
    expect(withinAwakeWindow(profile, new Date("2026-12-07T09:50:00Z"))).toBe(false); // 06:50
    expect(withinAwakeWindow(profile, new Date("2026-12-08T01:50:00Z"))).toBe(true); // 22:50 (20 min depois)
    expect(withinAwakeWindow(profile, new Date("2026-12-08T02:00:00Z"))).toBe(false); // 23:00
    expect(withinAwakeWindow({ ...profile, sleepTime: "00:30" }, new Date("2026-12-08T02:50:00Z"))).toBe(true); // 23:50
  });

  it("textos de compromisso usam horário absoluto (podem sair alguns minutos antes)", () => {
    const list = computeReminders(input({ items: [{ kind: "evento", key: "ev:z", title: "Avaliação", start: "18:00", allDay: false, sourceId: "z", leadMinutes: 0 }] }));
    const ev = list.find((r) => r.key.startsWith("evento:z"));
    expect(ev?.body).toBe("Começa às 18:00");
  });
});

describe("silêncio, limite diário, adiar e novos lembretes", () => {
  it("horário silencioso (inclusive passando da meia-noite)", () => {
    expect(inQuietHours(23 * 60, "22:00", "07:00")).toBe(true);
    expect(inQuietHours(6 * 60 + 59, "22:00", "07:00")).toBe(true);
    expect(inQuietHours(7 * 60, "22:00", "07:00")).toBe(false);
    expect(inQuietHours(13 * 60 + 30, "13:00", "14:00")).toBe(true);
    expect(inQuietHours(14 * 60, "13:00", "14:00")).toBe(false);
    expect(inQuietHours(10 * 60, "10:00", "10:00")).toBe(false);
  });

  it("no horário silencioso só compromissos e tarefas marcados pela pessoa avisam", () => {
    const r = byKey(computeReminders(input({ prefs: { ...DEFAULT_NOTIFICATION_PREFS, quietHours: true, quietStart: "09:00", quietEnd: "16:00" } })));
    expect(r.has("evento:e1:2026-12-07")).toBe(true); // 09:15, compromisso
    expect(r.has("tarefa:t1:2026-12-07")).toBe(true); // 15:00, tarefa
    expect(r.has("refeicao:almoco:2026-12-07")).toBe(false); // 12:30
    expect(r.has("academia:2026-12-07")).toBe(false); // 15:00
    expect(r.has("resumo:2026-12-07")).toBe(true); // 07:05, fora do silêncio
  });

  it("todo lembrete tem prioridade; compromissos e tarefas são essenciais", () => {
    const r = byKey(computeReminders(input()));
    expect(r.get("evento:e1:2026-12-07")).toMatchObject({ priority: 1, essential: true });
    expect(r.get("academia:2026-12-07")).toMatchObject({ priority: 1, essential: false });
    expect(r.get("refeicao:almoco:2026-12-07")).toMatchObject({ priority: 2, essential: false });
    expect(r.get("sono:2026-12-07")?.priority).toBe(2);
  });

  it("limite diário: sai o mais importante primeiro, e compromissos passam sempre", () => {
    const all = computeReminders(input());
    const capped = applyDailyCap(all, 0, 2);
    const nonEssential = capped.filter((r) => !r.essential);
    expect(nonEssential).toHaveLength(2);
    expect(nonEssential.every((r) => r.priority === 1 || r.priority === 2)).toBe(true);
    expect(capped.filter((r) => r.essential)).toHaveLength(all.filter((r) => r.essential).length);
    expect(applyDailyCap(all, 5, 5).every((r) => r.essential)).toBe(true);
    expect(applyDailyCap(all, 3, 0)).toEqual(all);
  });

  it("revisão da semana só no domingo, às 18h; recuperação depois de treino muito intenso", () => {
    expect(byKey(computeReminders(input({ weekday: 0 }))).get("revisao:2026-12-07")?.at).toBe(18 * 60);
    expect(byKey(computeReminders(input({ weekday: 3 }))).has("revisao:2026-12-07")).toBe(false);
    expect(byKey(computeReminders(input({ weekday: 0, prefs: { ...DEFAULT_NOTIFICATION_PREFS, weeklyReview: false } }))).has("revisao:2026-12-07")).toBe(false);
    const rec = byKey(computeReminders(input({ intenseYesterday: true })));
    expect(rec.get("recuperacao:2026-12-07")).toMatchObject({ at: 8 * 60, url: "/recuperacao", priority: 3 });
    expect(byKey(computeReminders(input({ intenseYesterday: false }))).has("recuperacao:2026-12-07")).toBe(false);
  });
});

describe("resumo do dia personalizável", () => {
  it("sem escolha, continua igual: 5 min depois de acordar, com treino, compromissos e tarefas", () => {
    const r = byKey(computeReminders(input()));
    expect(r.get("resumo:2026-12-07")).toMatchObject({ at: 7 * 60 + 5, title: "Bom dia! Seu dia", body: "Hoje: academia às 16:00 (Ficha A), 2 compromissos, 3 tarefas.", url: "/hoje" });
  });

  it("no horário escolhido e só com os itens escolhidos, na ordem fixa", () => {
    const prefs = { ...DEFAULT_NOTIFICATION_PREFS, summaryTime: "08:15", summaryItems: ["sono", "agua", "refeicoes"] as SummaryItem[] };
    const r = byKey(computeReminders(input({ prefs, pendingHabits: ["Ler 10 páginas"] })));
    const s = r.get("resumo:2026-12-07")!;
    expect(s.at).toBe(8 * 60 + 15);
    expect(s.body).toBe("Hoje: 1 refeição planejada, meta de água: 2 L, dormir às 22:30.");
  });

  it("hábitos do dia e tarde da noite: o título acompanha o horário", () => {
    const prefs = { ...DEFAULT_NOTIFICATION_PREFS, summaryTime: "19:00", summaryItems: ["habitos"] as SummaryItem[] };
    const s = byKey(computeReminders(input({ prefs, pendingHabits: ["Ler", "Meditar"] }))).get("resumo:2026-12-07")!;
    expect(s.title).toBe("Boa noite! Seu dia");
    expect(s.body).toBe("Hoje: 2 hábitos.");
    const afternoon = byKey(computeReminders(input({ prefs: { ...prefs, summaryTime: "13:00" }, pendingHabits: ["Ler"] }))).get("resumo:2026-12-07")!;
    expect(afternoon.title).toBe("Boa tarde! Seu dia");
  });

  it("nunca antes de acordar; sem nada para dizer, mostra a mensagem padrão", () => {
    expect(summaryMinutes({ summaryTime: "05:00" }, "07:00")).toBe(7 * 60);
    expect(summaryMinutes({ summaryTime: "" }, "07:00")).toBe(7 * 60 + 5);
    expect(summaryMinutes({}, "06:30")).toBe(6 * 60 + 35);
    const prefs = { ...DEFAULT_NOTIFICATION_PREFS, summaryItems: ["habitos"] as SummaryItem[] };
    expect(byKey(computeReminders(input({ prefs }))).get("resumo:2026-12-07")!.body).toBe("Nada marcado para hoje. Bom dia para recuperar e organizar a semana.");
  });
});
