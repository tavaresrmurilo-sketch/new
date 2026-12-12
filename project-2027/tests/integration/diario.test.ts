import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it, vi } from "vitest";
import * as diario from "@/app/(app)/nutricao/diary-actions";
import * as recuperacao from "@/app/(app)/recuperacao/actions";
import { addDays } from "@/lib/dates";
import { db } from "@/lib/db";
import * as t from "@/lib/db/schema";
import { lookupProduct } from "@/lib/nutrition/barcode";
import { actAs, birthDateForAge, createUser, form, today, type TestUser } from "./helpers";

let adult: TestUser;
let teen: TestUser;
let other: TestUser;

const entriesOf = (userId: string) => db.select().from(t.foodEntries).where(eq(t.foodEntries.userId, userId));

beforeAll(async () => {
  adult = await createUser();
  other = await createUser();
  teen = await createUser({ signup: { birthDate: birthDateForAge(15), guardianConsent: "on" }, onboarding: { goals: ["energia", "sono"] } });
});

describe("diário alimentar (TACO)", () => {
  it("adulto: busca com kcal, registra por medida caseira e por gramas com os valores da tabela", async () => {
    actAs(adult);
    const results = await diario.searchFoodsAction("arroz tipo 1 cozido");
    const rice = results.find((r) => r.tacoId === 3)!;
    expect(rice).toMatchObject({ name: "Arroz, tipo 1, cozido", kcal: 128 });
    expect(rice.measures.some((m) => m.label === "colher de sopa" && m.grams === 25)).toBe(true);

    expect(await diario.addTacoEntry(form({ date: today(), slot: "almoco", tacoId: "3", measure: "colher de sopa", quantity: "4" }))).toMatchObject({ ok: true });
    expect(await diario.addTacoEntry(form({ date: today(), slot: "almoco", tacoId: "561", grams: "80" }))).toMatchObject({ ok: true });
    const rows = await entriesOf(adult.id);
    const r1 = rows.find((r) => r.foodRef === "3")!;
    expect(r1).toMatchObject({ source: "taco", quantityG: 100, kcal: 128, portionLabel: "4 × colher de sopa (100 g)", estimated: false });
    const r2 = rows.find((r) => r.foodRef === "561")!;
    expect(r2.quantityG).toBe(80);
    expect(r2.kcal).toBeCloseTo(60.8, 1); // 76 kcal/100 g × 0,8
  });

  it("recusa medida inexistente, quantidade absurda e datas fora da janela do diário", async () => {
    actAs(adult);
    expect(await diario.addTacoEntry(form({ date: today(), slot: "almoco", tacoId: "3", measure: "balde", quantity: "1" }))).toMatchObject({ ok: false });
    expect(await diario.addTacoEntry(form({ date: today(), slot: "almoco", tacoId: "3", grams: "999999" }))).toMatchObject({ ok: false });
    expect(await diario.addTacoEntry(form({ date: addDays(today(), 1), slot: "almoco", tacoId: "3", grams: "100" }))).toMatchObject({ ok: false });
    expect(await diario.addTacoEntry(form({ date: addDays(today(), -31), slot: "almoco", tacoId: "3", grams: "100" }))).toMatchObject({ ok: false });
    expect(await diario.addTacoEntry(form({ date: today(), slot: "ceia_da_madrugada", tacoId: "3", grams: "100" }))).toMatchObject({ ok: false });
    expect(await diario.addTacoEntry(form({ date: today(), slot: "almoco", tacoId: "99999", grams: "100" }))).toMatchObject({ ok: false });
  });

  it("menor de 18 anos: sem calorias na busca nem no registro manual", async () => {
    actAs(teen);
    const results = await diario.searchFoodsAction("banana prata");
    expect(results.length).toBeGreaterThan(0);
    expect(results.every((r) => r.kcal === undefined && r.per100 === null)).toBe(true);
    expect(await diario.addManualEntry(form({ date: today(), slot: "lanche_tarde", name: "Bolo da vó", grams: "60", kcal: "300" }))).toMatchObject({ ok: true });
    const [row] = await entriesOf(teen.id);
    expect(row).toMatchObject({ source: "manual", name: "Bolo da vó", kcal: null, estimated: true });
  });

  it("ninguém remove o registro de outra pessoa", async () => {
    actAs(adult);
    const [mine] = await entriesOf(adult.id);
    actAs(other);
    expect(await diario.deleteFoodEntry(mine!.id)).toMatchObject({ ok: false });
    expect((await entriesOf(adult.id)).some((r) => r.id === mine!.id)).toBe(true);
    actAs(adult);
    expect(await diario.deleteFoodEntry(mine!.id)).toMatchObject({ ok: true });
  });
});

describe("código de barras", () => {
  const offBody = (name: string) => ({
    status: 1,
    product: { product_name: name, brands: "Marca Teste", quantity: "200 ml", nutriments: { "energy-kcal_100g": 42, proteins_100g: 3.1, carbohydrates_100g: 4.8, fat_100g: 1, sodium_100g: 0.05 } },
  });

  it("consulta o Open Food Facts uma vez e depois usa o cache; erros não inventam dados", async () => {
    const code = "96385074";
    await db.delete(t.foodProducts).where(eq(t.foodProducts.barcode, code));
    const fetcher = vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify(offBody("Leite de teste")), { status: 200, headers: { "content-type": "application/json" } }));
    const first = await lookupProduct(code, fetcher as unknown as typeof fetch);
    expect(first).toMatchObject({ status: "found", product: { name: "Leite de teste", brand: "Marca Teste" } });
    const second = await lookupProduct(code, fetcher as unknown as typeof fetch);
    expect(second.status).toBe("found");
    expect(fetcher).toHaveBeenCalledTimes(1);
    const [url, init] = fetcher.mock.calls[0]!;
    expect(url).toBe(`https://world.openfoodfacts.org/api/v2/product/${code}.json?fields=product_name,product_name_pt,generic_name,brands,quantity,serving_quantity,nutriments,image_front_small_url`);
    expect((init?.headers as Record<string, string>)["User-Agent"]).toMatch(/^PROJECT2027\//);

    expect(await lookupProduct("4006381333932", fetcher as unknown as typeof fetch)).toEqual({ status: "invalid" });
    const missing = vi.fn(async () => new Response(JSON.stringify({ status: 0 }), { status: 200 }));
    await db.delete(t.foodProducts).where(eq(t.foodProducts.barcode, "036000291452"));
    expect(await lookupProduct("036000291452", missing as unknown as typeof fetch)).toEqual({ status: "not_found" });
    const down = vi.fn(async () => {
      throw new Error("rede fora");
    });
    await db.delete(t.foodProducts).where(eq(t.foodProducts.barcode, "4006381333931"));
    expect(await lookupProduct("4006381333931", down as unknown as typeof fetch)).toEqual({ status: "unavailable" });
  });

  it("registra produto só depois de consultado (valores do cache, nunca do navegador)", async () => {
    actAs(adult);
    expect(await diario.addProductEntry(form({ date: today(), slot: "lanche_manha", barcode: "4006381333931", grams: "200" }))).toMatchObject({ ok: false });
    expect(await diario.addProductEntry(form({ date: today(), slot: "lanche_manha", barcode: "96385074", grams: "200" }))).toMatchObject({ ok: true });
    const row = (await entriesOf(adult.id)).find((r) => r.foodRef === "96385074")!;
    expect(row).toMatchObject({ source: "rotulo", name: "Leite de teste", brand: "Marca Teste", quantityG: 200, kcal: 84 });
    expect(row.sodiumMg).toBeCloseTo(100, 5);
  });
});

describe("alimentos por foto", () => {
  it("sem provedor de IA configurado, a foto fica indisponível (e nada é salvo)", async () => {
    actAs(adult);
    const result = await diario.identifyPhotoAction("data:image/jpeg;base64,/9j/4AAQSkZJRg==");
    expect(result).toMatchObject({ ok: false });
    expect((result as { error: string }).error).toMatch(/provedor de IA/);
    expect(await diario.addPhotoEntries({ date: today(), slot: "almoco", items: [{ name: "Arroz", grams: 100, tacoId: 3 }] })).toMatchObject({ ok: false });
    actAs(teen);
    expect(await diario.identifyPhotoAction("data:image/jpeg;base64,/9j/4AAQSkZJRg==")).toMatchObject({ ok: false });
  });
});

describe("hidratação", () => {
  it("meta dentro da faixa segura para a idade e recipientes personalizados", async () => {
    actAs(adult);
    expect(await recuperacao.saveWaterSettings(form({ goal: "3500", label: ["Copo", "Garrafa térmica", "copo"], ml: ["250", "750", "300"] }))).toMatchObject({ ok: true });
    let [p] = await db.select({ goal: t.profiles.hydrationGoalMl, containers: t.profiles.waterContainers }).from(t.profiles).where(eq(t.profiles.userId, adult.id));
    expect(p).toEqual({ goal: 3500, containers: [{ label: "Copo", ml: 250 }, { label: "Garrafa térmica", ml: 750 }] });
    expect(await recuperacao.saveWaterSettings(form({ goal: "6000", label: ["Copo"], ml: ["200"] }))).toMatchObject({ ok: false });
    expect(await recuperacao.saveWaterSettings(form({ goal: "2000", label: [""], ml: ["5"] }))).toMatchObject({ ok: false });

    actAs(teen);
    expect(await recuperacao.saveWaterSettings(form({ goal: "3500", label: ["Copo"], ml: ["200"] }))).toMatchObject({ ok: false });
    expect(await recuperacao.saveWaterSettings(form({ goal: "2500", label: ["Copo"], ml: ["200"] }))).toMatchObject({ ok: true });
    [p] = await db.select({ goal: t.profiles.hydrationGoalMl, containers: t.profiles.waterContainers }).from(t.profiles).where(eq(t.profiles.userId, teen.id));
    expect(p!.goal).toBe(2500);
  });

  it("desfazer remove só o último registro de hoje da própria pessoa", async () => {
    actAs(other);
    await recuperacao.addWater(300);
    actAs(adult);
    await recuperacao.addWater(200);
    await new Promise((r) => setTimeout(r, 15));
    await recuperacao.addWater(750);
    expect(await recuperacao.undoLastWater()).toMatchObject({ ok: true, message: "750 ml removidos." });
    const mine = await db.select().from(t.hydrationLogs).where(and(eq(t.hydrationLogs.userId, adult.id), eq(t.hydrationLogs.date, today())));
    expect(mine.map((w) => w.amountMl)).toEqual([200]);
    const theirs = await db.select().from(t.hydrationLogs).where(eq(t.hydrationLogs.userId, other.id));
    expect(theirs.map((w) => w.amountMl)).toEqual([300]);
  });
});
