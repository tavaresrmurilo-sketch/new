import { describe, expect, it } from "vitest";
import { DASHBOARD_IDS, dashboardLayout, visibleDashboardCards } from "@/lib/dashboard";
import type { AgendaItem } from "@/lib/data/agenda";
import { DEFAULT_MEAL_TIMES } from "@/lib/nutrition/slots";
import { buildRoutine, DEFAULT_SPAN_MIN, MAIN_LIMIT, mealViews, nextOpenMeal } from "@/lib/routine";

const at = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
const item = (key: string, start: string | null, patch: Partial<AgendaItem> = {}): AgendaItem =>
  ({ key, kind: "evento", title: key, start, end: null, allDay: false, done: false, ...patch }) as AgendaItem;

describe("rotina do dia", () => {
  const items = [
    item("sleep:dormir", "22:30"),
    item("event:almoco", "12:30", { end: "13:15" }),
    item("wake:acordar", "06:30"),
    item("event:trabalho", "09:00", { end: "18:00" }),
    item("event:viagem", null, { allDay: true }),
    item("task:conta", "17:00"),
  ];

  it("ordena do acordar ao dormir e separa o que é do dia inteiro", () => {
    const routine = buildRoutine(items, at("08:00"), "06:30");
    expect(routine.timed.map((i) => i.key)).toEqual(["wake:acordar", "event:trabalho", "event:almoco", "task:conta", "sleep:dormir"]);
    expect(routine.allDay.map((i) => i.key)).toEqual(["event:viagem"]);
    expect(routine.focus?.key).toBe("event:trabalho");
  });

  it("no meio de dois compromissos, abre o que começou por último; feito não fica aberto", () => {
    expect(buildRoutine(items, at("12:40"), "06:30").focus?.key).toBe("event:almoco");
    const done = items.map((i) => (i.key === "event:almoco" ? { ...i, done: true } : i));
    expect(buildRoutine(done, at("12:40"), "06:30").focus?.key).toBe("event:trabalho");
  });

  it("sem hora de término, vale por 45 minutos", () => {
    const only = [item("task:conta", "17:00")];
    const moment = (now: string) => buildRoutine(only, at(now), "06:30").timed[0]!.moment;
    expect(DEFAULT_SPAN_MIN).toBe(45);
    expect([moment("16:59"), moment("17:00"), moment("17:45"), moment("17:46")]).toEqual(["depois", "agora", "agora", "antes"]);
  });

  it("quem dorme depois da meia-noite: dormir fecha o dia, em vez de abrir", () => {
    const late = [item("sleep:dormir", "00:30"), item("wake:acordar", "08:00"), item("task:lixo", "23:00")];
    const routine = buildRoutine(late, at("21:00"), "08:00");
    expect(routine.timed.map((i) => i.key)).toEqual(["wake:acordar", "task:lixo", "sleep:dormir"]);
    expect(routine.timed.at(-1)!.moment).toBe("depois");
    // Turno que passa da meia-noite continua "agora" até o fim do dia.
    const shift = buildRoutine([item("event:plantao", "19:00", { end: "07:00" })], at("23:30"), "08:00");
    expect(shift.timed[0]!.moment).toBe("agora");
  });

  it("dia sem nada: nada aberto", () => {
    expect(buildRoutine([], at("10:00"), "06:30")).toEqual({ timed: [], allDay: [], focus: null });
  });
});

describe("o que fica à vista na tela Hoje", () => {
  const day = [
    item("wake:acordar", "06:30", { kind: "sono" }),
    item("meal:cafe", "07:00", { kind: "refeicao" }),
    item("gym:hoje", "09:00", { kind: "treino", end: "10:00" }),
    item("meal:almoco", "12:30", { kind: "refeicao" }),
    item("event:estudos", "14:00", { end: "15:30" }),
    item("event:compromissos", "18:00", { end: "19:00" }),
    item("meal:jantar", "20:00", { kind: "refeicao" }),
    item("sleep:dormir", "22:30", { kind: "sono" }),
  ];
  const main = (now: string, items = day) => buildRoutine(items, at(now), "06:30").timed.filter((i) => i.main).map((i) => i.key);
  const mark = (...keys: string[]) => day.map((i) => (keys.includes(i.key) ? { ...i, done: true } : i));
  const focus = (now: string, items = day) => buildRoutine(items, at(now), "06:30").focus?.key;

  it("o que está marcado e a próxima refeição; acordar e as outras refeições ficam no dia inteiro", () => {
    expect(main("08:30")).toEqual(["gym:hoje", "meal:almoco", "event:estudos", "event:compromissos"]);
    expect(main("07:10")).toEqual(["meal:cafe", "gym:hoje", "event:estudos", "event:compromissos"]);
    expect(main("07:10", mark("meal:cafe"))).toEqual(["gym:hoje", "meal:almoco", "event:estudos", "event:compromissos"]);
    expect(main("19:30")).toEqual(["gym:hoje", "event:estudos", "event:compromissos", "meal:jantar"]);
  });

  it("a hora de dormir aparece quando não falta mais nada", () => {
    expect(main("20:50")).toEqual(["gym:hoje", "event:estudos", "event:compromissos", "sleep:dormir"]);
    expect(focus("20:50", mark("gym:hoje"))).toBe("sleep:dormir");
    expect(focus("23:30", mark("gym:hoje"))).toBeUndefined();
  });

  it("aberto: o treino que já podia ter começado; depois, o que acontece agora ou vem em seguida", () => {
    expect(focus("08:30")).toBe("gym:hoje");
    expect(focus("14:20")).toBe("gym:hoje");
    expect(focus("14:20", mark("gym:hoje"))).toBe("event:estudos");
    expect(focus("16:00", mark("gym:hoje"))).toBe("event:compromissos");
  });

  it("em dias muito cheios, o que já passou sai primeiro, e o treino pendente continua", () => {
    const full = [...day, ...["08:00", "10:15", "11:15", "16:00", "17:00"].map((time, i) => item(`event:reuniao${i}`, time, { end: null }))];
    const keys = main("15:00", full);
    expect(keys).toHaveLength(MAIN_LIMIT);
    expect(keys).toEqual(["gym:hoje", "event:estudos", "event:reuniao3", "event:reuniao4", "event:compromissos", "meal:jantar"]);
  });
});

describe("refeições do dia", () => {
  const schedule: Parameters<typeof mealViews>[0] = (["cafe_da_manha", "almoco", "jantar"] as const).map((slot) => {
    const { time } = DEFAULT_MEAL_TIMES[slot];
    return { slot, time, minutes: at(time) };
  });
  type Slot = "cafe_da_manha" | "almoco" | "jantar";
  const meal = (slot: Slot, status: string) => ({ slot, status });

  it("junta o plano e o diário por horário, e inclui o que foi comido fora da rotina", () => {
    const views = mealViews(schedule, [meal("cafe_da_manha", "feita"), meal("almoco", "planejada")], [{ slot: "ceia" as const }], DEFAULT_MEAL_TIMES);
    expect(views.map((v) => [v.slot, v.done])).toEqual([
      ["cafe_da_manha", true],
      ["almoco", false],
      ["jantar", false],
      ["ceia", true],
    ]);
  });

  it("refeição pulada não conta como registrada", () => {
    expect(mealViews(schedule, [meal("cafe_da_manha", "pulada")], [], DEFAULT_MEAL_TIMES)[0]!.done).toBe(false);
  });

  it("a próxima é a primeira sem registro, até 45 minutos depois do horário", () => {
    const views = mealViews(schedule, [meal("cafe_da_manha", "feita")], [], DEFAULT_MEAL_TIMES);
    expect(nextOpenMeal(views, at("12:40"))?.slot).toBe("almoco");
    expect(nextOpenMeal(views, at("13:20"))?.slot).toBe("jantar");
    expect(nextOpenMeal(views, at("23:00"))).toBeNull();
  });
});

describe("partes da tela Hoje", () => {
  it("água e alimentação ficam no alto, a rotina no meio e o acompanhamento embaixo", () => {
    expect(visibleDashboardCards(null).slice(0, 3)).toEqual(["agua", "refeicao", "treino"]);
    expect(visibleDashboardCards(null).slice(-4)).toEqual(["progresso", "marco", "conquistas", "semana"]);
    expect(visibleDashboardCards(null)).toHaveLength(DASHBOARD_IDS.length);
  });

  it("a ordem salva vale para o acompanhamento; o resto continua no lugar", () => {
    const { order } = dashboardLayout({ dashboardOrder: ["semana", "tarefas", "agua", "progresso"] });
    expect(order.slice(0, 2)).toEqual(["agua", "refeicao"]);
    expect(order.indexOf("semana")).toBeLessThan(order.indexOf("progresso"));
    expect([...order].sort()).toEqual([...DASHBOARD_IDS].sort());
  });

  it("quem escondeu um cartão antes continua sem ele, e valores desconhecidos são ignorados", () => {
    const visible = visibleDashboardCards({ dashboardHidden: ["agua", "tarefas", "calendario"], dashboardOrder: ["calendario", "semana"] });
    expect(visible).not.toContain("agua");
    expect(visible).not.toContain("tarefas");
    expect(visible).toHaveLength(DASHBOARD_IDS.length - 2);
  });
});
