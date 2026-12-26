import { writeFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { CONVERSAS, type Conversa } from "./assistente-conversas";
import { conversar, pessoaComDados } from "./assistente-pessoa";
import type { TestUser } from "./helpers";

/** O assistente, sem IA externa, entende como as pessoas escrevem e acompanha o assunto. */
let adulta: TestUser;
let adolescente: TestUser;

beforeAll(async () => {
  adulta = await pessoaComDados();
  adolescente = await pessoaComDados("adolescente");
});

const nome = (c: Conversa) => c.falas.map((f) => f.diz).join(" → ");
const medida: Array<{ grupo: string; diz: string; problemas: string[]; texto: string }> = [];

describe.each([...new Set(CONVERSAS.map((c) => c.grupo))])("%s", (grupo) => {
  it.each(CONVERSAS.filter((c) => c.grupo === grupo).map((c) => [nome(c), c] as const))("%s", async (_, conversa) => {
    const falas = await conversar(conversa.pessoa === "adolescente" ? adolescente : adulta, conversa);
    medida.push(...falas.map((f) => ({ grupo, ...f })));
    if (process.env.MEDIR_CONVERSAS) writeFileSync(process.env.MEDIR_CONVERSAS, JSON.stringify(medida, null, 1));
    for (const f of falas) expect(f.problemas, `“${f.diz}” →\n${f.texto}`).toEqual([]);
  });
});
