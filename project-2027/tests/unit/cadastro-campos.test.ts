import { describe, expect, it } from "vitest";
import { birthDateFrom, birthDateText, readBirthDate, typeBirthDate } from "@/lib/birth-date";
import { suggestEmail } from "@/lib/email-typo";

/** O que aparece no campo a cada tecla, como quem digita no teclado de números. */
function typing(keys: string): string {
  let shown = "";
  for (const k of keys) shown = typeBirthDate(k === "<" ? shown.slice(0, -1) : shown + k);
  return shown;
}

describe("data de nascimento digitada", () => {
  it("formata enquanto a pessoa digita só os números", () => {
    expect(typing("1")).toBe("1");
    expect(typing("15")).toBe("15");
    expect(typing("150")).toBe("15/0");
    expect(typing("15061990")).toBe("15/06/1990");
    expect(typing("150619901")).toBe("15/06/1990");
  });

  it("quem digita as barras não precisa do zero na frente", () => {
    expect(typing("5/8/1990")).toBe("05/08/1990");
    expect(typing("15/06/1990")).toBe("15/06/1990");
    expect(typing("15//06/1990")).toBe("15/06/1990");
    expect(typing("/15")).toBe("15");
  });

  it("apagar funciona até o começo, sem travar na barra", () => {
    expect(typing("1506<")).toBe("15/0");
    expect(typing("1506<<")).toBe("15/");
    expect(typing("1506<<<")).toBe("15");
    expect(typing("1506<<<<<")).toBe("");
    expect(typing("15061990<<<<1985")).toBe("15/06/1985");
  });

  it("aceita a data colada e a que o navegador preenche sozinho", () => {
    expect(typeBirthDate("1990-06-15")).toBe("15/06/1990");
    expect(typeBirthDate("15.06.1990")).toBe("15/06/1990");
    expect(typeBirthDate("15-6-1990")).toBe("15/06/1990");
    expect(typeBirthDate(" 15061990 ")).toBe("15/06/1990");
  });

  it("vira a data que o servidor espera, ou nada", () => {
    expect(birthDateFrom("15/06/1990")).toBe("1990-06-15");
    expect(birthDateFrom("29/02/2008")).toBe("2008-02-29");
    expect(birthDateFrom("29/02/2009")).toBeNull();
    expect(birthDateFrom("31/04/1990")).toBeNull();
    expect(birthDateFrom("15/06/90")).toBeNull();
    expect(birthDateText("1990-06-15")).toBe("15/06/1990");
    expect(birthDateText("")).toBe("");
    expect(birthDateText(null)).toBe("");
  });

  it("diz a idade ou o que conferir", () => {
    const today = "2026-12-24";
    expect(readBirthDate("15/06/1990", today)).toEqual({ iso: "1990-06-15", age: 36, problem: null });
    expect(readBirthDate("24/12/2008", today).age).toBe(18);
    expect(readBirthDate("25/12/2008", today).age).toBe(17);
    expect(readBirthDate("", today)).toEqual({ iso: null, age: null, problem: null });
    expect(readBirthDate("15/06", today).problem).toMatch(/Complete a data/);
    expect(readBirthDate("31/02/1990", today).problem).toMatch(/não existe/);
    expect(readBirthDate("15/06/2990", today).problem).toMatch(/ainda não chegou/);
    expect(readBirthDate("15/06/1096", today).problem).toMatch(/Confira o ano/);
  });
});

describe("erro de digitação no e-mail", () => {
  it("pergunta quando o endereço parece errado", () => {
    const cases: Array<[string, string]> = [
      ["ana@gmail.con", "ana@gmail.com"],
      ["ana@gmail.co", "ana@gmail.com"],
      ["ana@gmail.cm", "ana@gmail.com"],
      ["ana@gmial.com", "ana@gmail.com"],
      ["ana@gamil.com", "ana@gmail.com"],
      ["ana@gnail.com", "ana@gmail.com"],
      ["ana@gmai.com", "ana@gmail.com"],
      ["ana@gmail", "ana@gmail.com"],
      ["ana@gmail.com.br", "ana@gmail.com"],
      ["ana.silva+treino@GMAIL.CON", "ana.silva+treino@gmail.com"],
      ["ana@hotmal.con", "ana@hotmail.com"],
      ["ana@hotmial.com", "ana@hotmail.com"],
      ["ana@outlok.com", "ana@outlook.com"],
      ["ana@yaho.com.br", "ana@yahoo.com.br"],
      ["ana@yahoo.com.b", "ana@yahoo.com.br"],
      ["ana@iclod.com", "ana@icloud.com"],
      ["ana@uol.com", "ana@uol.com.br"],
      ["ana@uol", "ana@uol.com.br"],
    ];
    for (const [typed, expected] of cases) expect(suggestEmail(typed), typed).toBe(expected);
  });

  it("não incomoda quem digitou certo, nem endereços de empresas e escolas", () => {
    const right = [
      "ana@gmail.com",
      "ana@Gmail.com ",
      "ana@hotmail.com.br",
      "ana@yahoo.com",
      "ana@live.com.br",
      "ana@mail.com",
      "ana@ymail.com",
      "ana@hotmart.com",
      "ana@sol.com.br",
      "ana@aol.com",
      "ana@example.com",
      "ana@empresa.com.br",
      "ana@usp.br",
      "ana@proton.me",
      "ana",
      "@gmail.con",
      "",
    ];
    for (const typed of right) expect(suggestEmail(typed), typed).toBeNull();
  });
});
