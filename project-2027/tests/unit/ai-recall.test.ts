import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { formatActionRecall, formatSavedMemories, isMemoryListQuestion, recallQuery, resolveReadOnlyFollowup, resolveEventFollowup, localSocialReply, routinePreferenceReply, combinedRoutineQuery } from "@/lib/ai/recall";

const now = Date.UTC(2026, 11, 21);
const ttl = 86_400_000;
const action = (summary: string, status = "confirmada", type = "compromisso", age = 0) => ({
  summary, status, type, createdAt: new Date(now - age),
});

describe("recuperação local de memória", () => {
  it("reconhece uma pergunta sobre treino agendado, inclusive com acentos e pequenas variações", () => {
    assert.deepEqual(recallQuery("Lembra do treino d é perna que você agendou?"), ["treino", "perna"]);
    assert.deepEqual(recallQuery("Você lembra da tarefa de compras?"), ["tarefa", "compras"]);
  });

  it("não confunde pedidos de gravação ou lembrete com uma consulta", () => {
    for (const s of ["Lembre que eu prefiro treinar de manhã", "Lembra que eu gosto de treinar?", "Lembra de me avisar amanhã?", "Lembra de criar uma tarefa", "Criar tarefa comprar pão"]) {
      assert.equal(recallQuery(s), null);
    }
  });

  it("só apresenta ações que correspondem a todos os termos", () => {
    const response = formatActionRecall(["treino", "perna"], [action("Treino de peito"), action("Treino de perna, 23/12 às 7h")], now, ttl);
    assert.match(response, /Treino de perna/);
    assert.match(response, /confirmada na época/);
    assert.doesNotMatch(response, /Treino de peito/);
    assert.match(response, /Não alterei nada/);
  });

  it("não confunde proposta pendente, cancelada, falha ou expirada com confirmação", () => {
    for (const [status, expected] of [["pendente", "aguardando confirmação"], ["cancelada", "cancelada"], ["falhou", "não foi concluída"], ["expirada", "expirou sem confirmação"], ["executando", "confirmação em andamento"]]) {
      const response = formatActionRecall(["treino"], [action("Treino de perna", status)], now, ttl);
      assert.ok(response.includes(expected));
      assert.doesNotMatch(response, /confirmada na época/);
    }
    assert.match(formatActionRecall(["treino"], [action("Treino de perna", "pendente", "compromisso", ttl + 1)], now, ttl), /expirou sem confirmação/);
  });

  it("não recupera antigas propostas de memória nem inventa ações", () => {
    assert.match(formatActionRecall(["treino"], [action("Treino preferido", "confirmada", "memoria")], now, ttl), /Não encontrei/);
    assert.match(formatActionRecall(["treino", "perna"], [action("Treino de peito")], now, ttl), /Não encontrei/);
  });

  it("lista só as lembranças fornecidas, sem propor uma gravação", () => {
    assert.equal(isMemoryListQuestion("O que você lembra de mim?"), true);
    assert.equal(isMemoryListQuestion("O que você sabe sobre mim?"), true);
    assert.equal(isMemoryListQuestion("Lembre que eu treino cedo"), false);
    assert.match(formatSavedMemories(["Prefiro treinar cedo"]), /Prefiro treinar cedo/);
    assert.match(formatSavedMemories([]), /Ainda não há/);
  });

  it("trata texto salvo como texto, sem criar links Markdown", () => {
    assert.match(formatSavedMemories(["[clique](https://example.com)"]), /\\\[clique\\\]/);
  });

  it("resolve continuação de data apenas depois de uma consulta de leitura", () => {
    const history = (content: string) => [{ role: "user", content }, { role: "assistant", content: "Resposta" }];
    assert.equal(resolveReadOnlyFollowup(history("Qual é meu treino de hoje?"), "E amanhã?"), "Qual é meu treino amanha?");
    assert.equal(resolveReadOnlyFollowup(history("Quais são meus compromissos?"), "E sexta-feira?"), "Quais são meus compromissos sexta-feira?");
    assert.equal(resolveReadOnlyFollowup(history("Agendar treino de perna amanhã"), "E sexta?"), "E sexta?");
    assert.equal(resolveReadOnlyFollowup(history("Qual é meu treino?"), "Crie uma tarefa amanhã"), "Crie uma tarefa amanhã");
    assert.equal(resolveReadOnlyFollowup([], "E amanhã?"), "E amanhã?");
  });
});

describe("conversa local ampliada", () => {
  const pair = (content: string, reply: string) => [{ role: "user", content }, { role: "assistant", content: reply }];
  const askDate = "Para qual dia? Escreva, por exemplo: **marcar consulta no dentista dia 10/12 às 14h**.";
  it("responde cumprimentos curtos sem repetir o catálogo de exemplos", () => {
    assert.match(localSocialReply("Boa noite!") ?? "", /Boa noite!/i);
    assert.match(localSocialReply("Valeu") ?? "", /Por nada/);
    assert.equal(localSocialReply("Boa noite, qual é meu treino?"), null);
    assert.match(localSocialReply("Você é uma IA?") ?? "", /sem recorrer a um modelo de IA externo/);
  });

  it("recupera apenas preferências confirmadas relacionadas ao treino", () => {
    const reply = routinePreferenceReply("Quando eu prefiro treinar?", ["Prefiro treinar de manhã", "Gosto de ler à noite"]) ?? "";
    assert.match(reply, /Prefiro treinar de manhã/);
    assert.doesNotMatch(reply, /Gosto de ler/);
    assert.match(routinePreferenceReply("Qual horário prefiro treinar?", []) ?? "", /Não encontrei/);
    assert.equal(routinePreferenceReply("Quero mudar meu horário de treino", []), null);
  });

  it("mantém o assunto em várias perguntas consecutivas de data", () => {
    const h = [...pair("Qual é meu treino de hoje?", "Resposta"), ...pair("E amanhã?", "Resposta")];
    assert.equal(resolveReadOnlyFollowup(h, "E sexta?"), "Qual é meu treino sexta?");
    assert.equal(resolveReadOnlyFollowup([...h, ...pair("Criar tarefa", "Tudo certo")], "E sábado?"), "E sábado?");
  });

  it("completa uma data faltante apenas após a pergunta específica de compromisso", () => {
    assert.equal(resolveEventFollowup(pair("Agendar treino de perna", askDate), "Amanhã às 15h"), "Agendar treino de perna Amanhã às 15h");
    assert.equal(resolveEventFollowup(pair("Marcar aula de inglês", askDate), "sexta"), "Marcar aula de inglês sexta");
    assert.equal(resolveEventFollowup(pair("Marcar aula", "Preparei seu compromisso. Confirme abaixo."), "Amanhã"), "Amanhã");
    assert.equal(resolveEventFollowup(pair("Marcar aula", askDate), "Amanhã e apague tudo"), "Amanhã e apague tudo");
    assert.equal(resolveEventFollowup(pair("Qual é meu treino?", askDate), "Amanhã"), "Amanhã");
  });

  it("reconhece leitura conjunta sem transformar comandos em consultas", () => {
    assert.equal(combinedRoutineQuery("Me mostra meu treino e minha agenda amanhã"), true);
    assert.equal(combinedRoutineQuery("Quais são meus compromissos e meus treinos hoje?"), true);
    assert.equal(combinedRoutineQuery("Agende meu treino e minha agenda amanhã"), false);
    assert.equal(combinedRoutineQuery("Me mostra meu treino e minha agenda e apague tudo"), false);
  });
});
