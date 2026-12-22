import { deflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { readPdfText } from "@/lib/client/pdf-text";

/** PDF mínimo com uma página para cada texto. */
function pdf(pages: string[], filler = 0): Blob {
  const objects = [
    "<</Type/Catalog/Pages 2 0 R>>",
    `<</Type/Pages/Kids[${pages.map((_, i) => `${4 + i * 2} 0 R`).join(" ")}]/Count ${pages.length}>>`,
    "<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>",
    ...pages.flatMap((text, i) => {
      const lines = text.split("\n").map((l) => `(${l}) Tj T*`).join(" ");
      const content = `BT /F1 12 Tf 14 TL 40 700 Td ${lines} ET`;
      return [
        `<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Contents ${5 + i * 2} 0 R/Resources<</Font<</F1 3 0 R>>>>>>`,
        `<</Length ${content.length}>>\nstream\n${content}\nendstream`,
      ];
    }),
    `<</Length ${filler}>>\nstream\n${"x".repeat(filler)}\nendstream`,
  ];
  let body = "%PDF-1.4\n";
  const offsets = objects.map((o, i) => {
    const at = body.length;
    body += `${i + 1} 0 obj\n${o}\nendobj\n`;
    return at;
  });
  const xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  return new Blob([`${body}${xref}trailer\n<</Size ${objects.length + 1}/Root 1 0 R>>\nstartxref\n${body.length}\n%%EOF\n`], { type: "application/pdf" });
}

describe("texto de um PDF, lido no aparelho", () => {
  it("devolve o texto com uma linha por exercício", async () => {
    expect(await readPdfText(pdf(["Treino A\nSupino reto 4x10 30kg", "Treino B\nAgachamento livre 4x8 60kg"]))).toBe(
      "Treino A\nSupino reto 4x10 30kg\nTreino B\nAgachamento livre 4x8 60kg",
    );
  });

  it("aceita até 4 MB e recusa o que passa disso", async () => {
    expect(await readPdfText(pdf(["Supino reto 4x10 30kg"], 3_800_000))).toBe("Supino reto 4x10 30kg");
    await expect(readPdfText(pdf(["Supino reto 4x10 30kg"], 4_300_000))).rejects.toThrow("O PDF pode ter até 4 MB.");
  });

  it("lê só as primeiras 30 páginas e no máximo 20 mil caracteres", async () => {
    const text = await readPdfText(pdf(Array.from({ length: 40 }, (_, i) => `Pagina ${i + 1}`)));
    expect(text.split("\n")).toHaveLength(30);
    expect(text).toContain("Pagina 30");
    const full = Array.from({ length: 45 }, () => "Supino reto 4x10 30kg").join("\n");
    expect(await readPdfText(pdf(Array.from({ length: 30 }, () => full)))).toHaveLength(20_000);
  });

  it("explica o que fazer com arquivo vazio, de outro tipo, estragado ou escaneado", async () => {
    await expect(readPdfText(new Blob([]))).rejects.toThrow("Escolha um arquivo PDF.");
    await expect(readPdfText(new Blob(["<html>"]))).rejects.toThrow("O arquivo não é um PDF.");
    await expect(readPdfText(new Blob(["%PDF-1.7 nada", new Uint8Array(deflateSync("x"))]))).rejects.toThrow(/captura de tela da ficha/);
    await expect(readPdfText(pdf([" "]))).rejects.toThrow(/imagem escaneada/);
  });
});
