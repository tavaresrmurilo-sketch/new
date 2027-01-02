# NEXVITA — versão 1.3

O PROJECT 2027 passa a se chamar NEXVITA. Parte da 1.2.1, sem reconstruir o app: endereço, contas, senhas, históricos, preferências, pontuação, funcionalidades gratuitas e proteções de menores continuam os mesmos.

## O que muda para quem usa

- **Nome e marca.** NEXVITA em todas as telas, na página inicial, no ícone, na abertura, nas notificações, nos e-mails, no PDF e nos arquivos baixados. Durante a transição aparece "NEXVITA — anteriormente PROJECT 2027", e quem já usava o app vê um aviso que explica a mudança. Ver [`marca-nexvita.md`](marca-nexvita.md).
- **Assistente.** Pediu para criar um lembrete, tarefa ou compromisso? O cartão de confirmação aparece sempre, mesmo quando a IA responde só com texto. Duas coisas na mesma frase viram dois cartões, e "toda segunda" vira repetição. Nada é gravado sem o toque em Confirmar. O cartão mostra o dia da semana ao lado da data. Se a IA propõe um dia diferente do que a pessoa falou ("terça"), o app devolve a proposta antes de mostrar o cartão.
- **Lembretes.** Os que a pessoa marcou avisam a qualquer hora, também durante o período de sono e na véspera. Quem não quer aviso escolhe "Sem lembrete". O padrão continua 30 minutos antes.
- **Treino.** Dias anteriores ao cadastro não aparecem mais como treino perdido.
- **Google Agenda e IA.** Os eventos do Google só vão para a IA externa com uma autorização à parte, em Ajustes › Assistente, desligada por padrão. No modo básico eles continuam nas respostas, montadas no próprio app.
- **Acesso menor ao Google Agenda.** O app passa a pedir só os eventos das agendas da própria pessoa. Antes pedia também os das agendas compartilhadas por outras, que nunca usou. Quem já conectou continua conectado. Acima do botão de conectar, o app explica o que lê, o que muda e como desconectar, e a Ajuda ganhou um artigo sobre isso.
- **Botões do Google** no padrão oficial, no tema claro e no escuro.
- **Assistente mais protegido.** O texto de um convite recebido na agenda é tratado como informação, nunca como ordem para a IA, e as respostas só abrem links do próprio app. Um endereço externo aparece como texto.
- **Política de Privacidade.** Reescrita conforme o tratamento real dos dados, com o que é lido do Google, para quê, por quanto tempo e como desconectar.
- **Abertura.** Receitas não liga mais um servidor só dela. Para as outras telas, uma visita gratuita, opcional e desligada, evita a espera de quem abre o app depois de um tempo parado (ver "Velocidade").

## Para quem administra

- **Cotas gratuitas** em Administração › Sistema: quanto já foi de cada uma, em que dia acaba no ritmo atual, avisos antes do fim e proteções automáticas. O app também gasta menos hospedagem, banco e IA, com as mesmas telas e funções. Ver [`cotas-e-crescimento.md`](cotas-e-crescimento.md).
- **Cópias de segurança em duas etapas**, no lugar de quatro: criar e guardar os dois arquivos; conferir os dois juntos. As provas exigidas são as mesmas. Ver [`recuperacao-de-desastre.md`](recuperacao-de-desastre.md).
- **Dois endereços ao mesmo tempo**, prontos para uma futura troca de domínio e desligados por padrão. Ver [`dominio-e-continuidade.md`](dominio-e-continuidade.md).
- **Verificação do Google:** o que já está atendido, a ordem dos passos, os textos e o roteiro do vídeo em [`verificacao-do-google.md`](verificacao-do-google.md).
- **Bibliotecas** atualizadas, sem falhas conhecidas em `npm audit`. O pacote `ws` saiu: não era usado.

## Velocidade

Na hospedagem, as telas e as rotas internas rodam em servidores separados, e cada um dorme alguns minutos depois do último uso. Quem abre o app depois disso espera o das telas ligar. A visita dos lembretes, a cada 15 minutos, liga só o das rotas.

Uma visita leve a cada 5 minutos, opcional e desligada, mantém os dois acordados sem usar o banco (`src/lib/warm-up.ts`). O consumo estimado e o teste de 3 dias recomendado estão no [README](../README.md) ("Servidor sempre acordado").

Os lembretes não acordam as telas de propósito. Com 15 minutos entre uma visita e outra, elas estariam sempre dormindo, e ligar mais um servidor a cada visita dobraria o gasto de processador, que tem limite por mês no plano gratuito.

Receitas e o painel Sistema tinham um limite de tempo próprio, e por isso rodavam em servidores só deles, que ligavam do zero. O limite próprio saiu de todas as telas e rotas; um teste impede que volte.

O que continua igual: o banco gratuito dorme depois de 5 minutos sem uso e leva cerca de meio segundo para acordar. As consultas da tela Hoje não são a causa: somam 4 ms com o banco acordado e cerca de 0,1 s logo depois de ele acordar.

## Banco de dados

Uma migração, que só acrescenta colunas (`drizzle/0031_google_na_ia.sql`): a autorização para usar eventos do Google na IA. Ela roda sozinha na publicação, antes do código novo. A versão 1.2.1 funciona com o banco já atualizado.

## Publicar

1. Ponto de restauração do banco e retrato das contagens ([`reversao.md`](reversao.md)).
2. Trocar `LEGAL_UPDATED` em `src/app/(site)/_components/legal.tsx` pela data da publicação.
3. Avisar as pessoas sobre o nome e a política, com antecedência.
4. Juntar na branch principal; a Vercel publica.
5. Conferir: entrar com senha, código e Google; Hoje; água; treino; compromisso com lembrete; assistente; PDF; e-mail; notificação; painel; página inicial. Com uma conta Google de verdade: conectar a agenda com a permissão nova, ver um evento, enviar, alterar e apagar um compromisso e desconectar.
6. No dia seguinte, abrir Administração › Sistema e ver se as oito cotas gratuitas mostram números.

## Voltar à 1.2.1

Promova a publicação anterior na Vercel ([`reversao.md`](reversao.md), item 2). O nome volta a ser o anterior, e os dados ficam como estão. Quem estiver com o app aberto continua salvando, na ida e na volta: a tela se recarrega sozinha na versão que está no ar. Quem conectou a agenda na 1.3 continua conectado na 1.2.1. Um cuidado: compromissos salvos com "Sem lembrete" na 1.3 avisam um minuto depois do início na 1.2.1, e a sincronização deles com o Google pode ser recusada até que o lembrete seja escolhido de novo.
