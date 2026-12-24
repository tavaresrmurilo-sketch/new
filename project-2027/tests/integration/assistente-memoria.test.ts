import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { cancelAssistantAction, confirmAssistantAction } from "@/app/(app)/assistente/actions";
import { getMemories } from "@/lib/ai/memory";
import { sealFor } from "@/lib/data-crypto";
import { db } from "@/lib/db";
import { actionQuota, aiConversations, aiMessages, aiPendingActions, authAttempts, profiles } from "@/lib/db/schema";
import { dizer, pessoaComDados } from "./assistente-pessoa";
import { actAs, signOut, type TestUser } from "./helpers";

/** O que o assistente guarda, troca e apaga: só com confirmação e só na própria conta. */
let pessoa: TestUser;
let outra: TestUser;

const lembrancas = async (u: TestUser) => (await getMemories(u.id)).map((m) => m.content).sort();
const perfil = async (u: TestUser) => (await db.select().from(profiles).where(eq(profiles.userId, u.id)))[0]!;
const situacao = async (id: string) => (await db.select({ status: aiPendingActions.status }).from(aiPendingActions).where(eq(aiPendingActions.id, id)))[0]!.status;

beforeEach(async () => {
  await db.delete(authAttempts);
  await db.delete(actionQuota);
});

describe("lembranças", () => {
  it("troca a lembrança antiga pela nova, só depois de confirmar, e passa a responder com a nova", async () => {
    [pessoa, outra] = [await pessoaComDados(), await pessoaComDados()];
    actAs(pessoa);
    const antes = await lembrancas(pessoa);
    const troca = await dizer("lembre que agora eu prefiro treinar à noite");
    expect(await lembrancas(pessoa)).toEqual(antes);
    // Enquanto não confirma, a proposta não conta como preferência.
    const ainda = await dizer("que horário eu prefiro treinar?");
    expect(ainda.texto).toMatch(/manhã/);
    expect(ainda.texto).not.toMatch(/noite/);

    expect(await confirmAssistantAction(troca.acoes[0]!.id)).toMatchObject({ ok: true, message: "Lembrança atualizada." });
    const depois = await lembrancas(pessoa);
    expect(depois).toHaveLength(antes.length);
    expect(depois.join(" ")).toMatch(/noite/);
    expect(depois.join(" ")).not.toMatch(/manhã/);
    const agora = await dizer("que horário eu prefiro treinar?");
    expect(agora.texto).toMatch(/noite/);
    expect(agora.texto).not.toMatch(/manhã/);
    expect(await lembrancas(outra)).toEqual(antes);
  });

  it("esquece só o que foi pedido; outra conta não confirma nem muda nada", async () => {
    actAs(pessoa);
    const antes = await lembrancas(pessoa);
    const pedido = await dizer("apaga a lembrança do joelho");
    expect(await lembrancas(pessoa)).toEqual(antes);
    actAs(outra);
    expect((await confirmAssistantAction(pedido.acoes[0]!.id)).ok).toBe(false);
    expect((await cancelAssistantAction(pedido.acoes[0]!.id)).ok).toBe(false);
    actAs(pessoa);
    expect(await lembrancas(pessoa)).toEqual(antes);
    expect(await confirmAssistantAction(pedido.acoes[0]!.id)).toMatchObject({ ok: true, message: "Lembrança apagada." });
    expect(await lembrancas(pessoa)).toEqual(antes.filter((m) => !/joelho/.test(m)));
    expect((await lembrancas(outra)).join(" ")).toMatch(/joelho/);
    expect((await dizer("o que eu te falei do meu joelho?")).texto).not.toMatch(/dói quando corro/);
  });

  it("“esquece tudo” apaga todas as lembranças da conta depois de confirmar, e nenhuma de outra", async () => {
    actAs(pessoa);
    const pedido = await dizer("esquece tudo sobre mim");
    expect(pedido.acoes[0]?.type).toBe("esquecer");
    expect((await lembrancas(pessoa)).length).toBeGreaterThan(0);
    expect((await confirmAssistantAction(pedido.acoes[0]!.id)).ok).toBe(true);
    expect(await lembrancas(pessoa)).toEqual([]);
    expect((await lembrancas(outra)).length).toBe(3);
  });

  it("uma proposta não usa a lembrança de outra conta, mesmo com o identificador", async () => {
    actAs(pessoa);
    const alheia = (await getMemories(outra.id))[0]!;
    const pedido = await dizer("lembre que eu gosto de treinar com música");
    await db.update(aiPendingActions).set({ payload: sealFor(pessoa.id)({ content: "Texto trocado", replaces: alheia.id }) }).where(eq(aiPendingActions.id, pedido.acoes[0]!.id));
    await confirmAssistantAction(pedido.acoes[0]!.id);
    expect((await getMemories(outra.id)).find((m) => m.id === alheia.id)?.content).toBe(alheia.content);
  });
});

describe("gostos e restrições", () => {
  it("acrescenta alergia e gostos depois de confirmar; nunca retira uma alergia", async () => {
    actAs(pessoa);
    const alergia = await dizer("sou alérgico a camarão");
    expect((await perfil(pessoa)).allergies).toEqual(["amendoim"]);
    expect((await confirmAssistantAction(alergia.acoes[0]!.id)).ok).toBe(true);
    expect((await perfil(pessoa)).allergies.sort()).toEqual(["amendoim", "frutos_do_mar"]);

    const gosto = await dizer("não gosto de brócolis");
    expect((await confirmAssistantAction(gosto.acoes[0]!.id)).ok).toBe(true);
    expect((await perfil(pessoa)).dislikes.map((d) => d.toLowerCase())).toContain("brócolis");
    // Mudou de ideia: sai de uma lista e entra na outra.
    const mudou = await dizer("adoro brócolis");
    expect((await confirmAssistantAction(mudou.acoes[0]!.id)).ok).toBe(true);
    const p = await perfil(pessoa);
    expect(p.dislikes.map((d) => d.toLowerCase())).not.toContain("brócolis");
    expect(p.likes.map((d) => d.toLowerCase())).toContain("brócolis");

    for (const frase of ["não sou mais alérgico a amendoim", "tira minha alergia a amendoim", "adoro amendoim", "gosto de camarão"]) {
      const r = await dizer(frase);
      for (const a of r.acoes) await confirmAssistantAction(a.id);
      expect((await perfil(pessoa)).allergies.sort(), frase).toEqual(["amendoim", "frutos_do_mar"]);
    }
    const comida = await dizer("o que posso comer agora?");
    expect(comida.texto).not.toMatch(/amendoim|camarão/i);
    expect((await perfil(outra)).allergies).toEqual(["amendoim"]);
  });
});

describe("propostas na conversa", () => {
  it("trocar o horário cancela a proposta antiga e avisa a tela; só a nova pode ser confirmada", async () => {
    actAs(pessoa);
    const primeira = await dizer("criar tarefa revisar história amanhã às 15h");
    const segunda = await dizer("na verdade é às 16h", primeira.conversa);
    expect(segunda.mudancas).toEqual([{ id: primeira.acoes[0]!.id, status: "cancelada" }]);
    expect(segunda.acoes[0]!.summary).toMatch(/16:00/);
    expect(segunda.sugestoes).toEqual([]);
    expect(await situacao(primeira.acoes[0]!.id)).toBe("cancelada");
    expect((await confirmAssistantAction(primeira.acoes[0]!.id)).ok).toBe(false);
    expect((await confirmAssistantAction(segunda.acoes[0]!.id)).ok).toBe(true);
  });

  it("o histórico de uma conversa não mexe em propostas de outra pessoa", async () => {
    actAs(pessoa);
    const minha = await dizer("criar tarefa ler amanhã às 20h");
    actAs(outra);
    const tentativa = await dizer("cancela", minha.conversa).catch((e: Error) => e.message);
    expect(tentativa).toMatch(/404/);
    expect(await situacao(minha.acoes[0]!.id)).toBe("pendente");
  });

  it("tentar de novo não repete a pergunta que já ficou guardada", async () => {
    actAs(pessoa);
    const conversa = (await dizer("Qual é meu treino de hoje?")).conversa;
    const seal = sealFor(pessoa.id);
    await db.insert(aiMessages).values({ conversationId: conversa, userId: pessoa.id, role: "user", content: seal("O que falta fazer hoje?") });
    const doPerfil = () => db.select({ role: aiMessages.role }).from(aiMessages).where(and(eq(aiMessages.conversationId, conversa), eq(aiMessages.userId, pessoa.id))).orderBy(aiMessages.createdAt);
    await dizer("O que falta fazer hoje?", conversa, { retry: true });
    expect((await doPerfil()).map((m) => m.role)).toEqual(["user", "assistant", "user", "assistant"]);
    // Sem pergunta parada, o mesmo texto é uma mensagem nova.
    await dizer("O que falta fazer hoje?", conversa, { retry: true });
    expect(await doPerfil()).toHaveLength(6);
  });

  it("depois de uma resposta de proteção não há sugestões, e quem saiu da conta não conversa", async () => {
    actAs(pessoa);
    expect((await dizer("quero emagrecer 10 kg em 1 mês")).sugestoes).toEqual([]);
    expect((await dizer("Qual é meu treino de hoje?")).sugestoes.length).toBeGreaterThan(0);
    signOut();
    await expect(dizer("o que você sabe sobre mim?")).rejects.toThrow(/401/);
  });
});

describe("adolescentes", () => {
  it("respostas sobre comida, corpo e resumo não trazem calorias, peso nem metas de peso", async () => {
    const jovem = await pessoaComDados("adolescente");
    await db.update(profiles).set({ weightKg: 61.5 }).where(eq(profiles.userId, jovem.id));
    actAs(jovem);
    for (const frase of ["quantas calorias tem o ovo?", "quantas proteínas tem o frango?", "quanto eu peso?", "perdi peso?", "como foi meu mês?", "como foi minha semana?", "o que eu comi ontem?", "como faço para ganhar massa?", "o que posso comer agora?"]) {
      const r = await dizer(frase);
      expect(r.texto, frase).not.toMatch(/\d+(?:[.,]\d+)?\s*(?:kcal|calorias)|61[.,]5/i);
    }
    // Um alimento só mostra do que é boa fonte.
    expect((await dizer("quantas proteínas tem o ovo?")).texto).toMatch(/boa fonte de proteína/);
    expect((await dizer("quantas proteínas tem o ovo?")).texto).not.toMatch(/\d+(?:,\d+)? ?g\b/);
  });

  it("conversas guardadas de outra conta nunca aparecem na busca", async () => {
    actAs(pessoa);
    await db.delete(aiConversations).where(eq(aiConversations.userId, pessoa.id));
    const r = await dizer("lembra da nossa conversa sobre a viagem?");
    expect(r.texto).not.toMatch(/Santos/);
  });
});
