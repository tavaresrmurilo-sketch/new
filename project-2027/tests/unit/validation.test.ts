import { describe, expect, it } from "vitest";
import { z } from "zod";
import { formToObject, splitList, zOptionalNumber, zOptionalTime, zWeekdays } from "@/lib/validation";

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
