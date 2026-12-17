import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Arquivo de verificação de propriedade do Google Search Console (exigido para aprovar o OAuth).
 * Precisa ficar em public/ para sempre, com o nome e o conteúdo exatos enviados pelo Google.
 */
describe("verificação do Google Search Console", () => {
  it("o arquivo continua em public/ com o conteúdo original, byte a byte", () => {
    const file = readFileSync(path.resolve(import.meta.dirname, "../../public/googlefea07aee0ace926d.html"));
    expect(file.toString("utf8")).toBe("google-site-verification: googlefea07aee0ace926d.html");
    expect(createHash("sha256").update(file).digest("hex")).toBe("a1c6ccf3e65a0a88c308b52c37a294e4f0f66b153f5a314022714aa1d4bf4036");
  });
});
