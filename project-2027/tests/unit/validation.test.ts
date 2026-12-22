import { describe, expect, it } from "vitest";
import { z } from "zod";
import { formToObject, pick, readJson, splitList, withoutNul, zOptionalNumber, zOptionalTime, zWeekdays } from "@/lib/validation";

describe("validação de formulários", () => {
  it("número opcional: ausente ou vazio vira null, vírgula decimal é aceita", () => {
    const schema = z.object({ load: zOptionalNumber(0, 500) });
    expect(schema.parse({})).toEqual({ load: null });
    expect(schema.parse({ load: "" })).toEqual({ load: null });
    expect(schema.parse({ load: "22,5" })).toEqual({ load: 22.5 });
    expect(schema.safeParse({ load: "900" }).success).toBe(false);
    expect(schema.safeParse({ load: "abc" }).success).toBe(false);
  });

  it("horário opcional", () => {
    expect(zOptionalTime.parse("")).toBeNull();
    expect(zOptionalTime.parse("07:30")).toBe("07:30");
    expect(zOptionalTime.safeParse("25:00").success).toBe(false);
  });

  it("dias da semana sem repetição e em ordem", () => {
    expect(zWeekdays.parse(["5", "1", "3", "1"])).toEqual([1, 3, 5]);
    expect(zWeekdays.safeParse(["7"]).success).toBe(false);
  });

  it("listas separadas por vírgula, ponto e vírgula ou linha", () => {
    expect(splitList("beterraba, berinjela;\n beterraba ,  ")).toEqual(["beterraba", "berinjela"]);
    expect(splitList(null)).toEqual([]);
  });

  it("FormData com campos múltiplos vira arrays", () => {
    const fd = new FormData();
    fd.append("gymDays", "1");
    fd.append("gymDays", "3");
    fd.append("name", "Ficha A");
    fd.append("$ACTION_ID_abc", "");
    expect(formToObject(fd, ["gymDays", "allergies"])).toEqual({ gymDays: ["1", "3"], name: "Ficha A", allergies: [] });
  });
});

describe("entradas hostis", () => {
  const read = (body: string, max?: number) => readJson(new Request("https://app.example/api", { method: "POST", body }), max);

  it("o caractere nulo sai dos textos, em qualquer nível; o resto fica como veio", () => {
    expect(withoutNul({ a: "x\0y", b: ["\0", { c: "ok\0" }], n: 1, v: null, d: undefined })).toEqual({ a: "xy", b: ["", { c: "ok" }], n: 1, v: null, d: undefined });
    const file = new File(["x"], "a.txt");
    expect(withoutNul({ file })).toEqual({ file });
  });

  it("corpo que não é JSON, grande demais ou aninhado sem fim vira null, sem erro", async () => {
    expect(await read('{"title":"Trei\\u0000no"}')).toEqual({ title: "Treino" });
    for (const body of ["", "{", "a", "\0"]) expect(await read(body)).toBeNull();
    expect(await read(JSON.stringify("a".repeat(30_000)))).toBeNull();
    expect(await read(JSON.stringify("a".repeat(30_000)), 40_000)).toHaveLength(30_000);
    const nested = await read("[".repeat(200_000) + "]".repeat(200_000), 1_000_000);
    expect(z.object({ a: z.string() }).safeParse(nested).success).toBe(false);
  });

  it("texto escolhido pelo endereço: só o que está na lista, nunca o que todo objeto tem", () => {
    const options = { erro: "Não deu certo." };
    expect(pick(options, "erro")).toBe("Não deu certo.");
    for (const key of ["constructor", "__proto__", "toString", "outro", ["erro"], undefined]) expect(pick(options, key)).toBeUndefined();
  });
});
