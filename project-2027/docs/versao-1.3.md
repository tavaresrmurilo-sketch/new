# NEXVITA — versão 1.3

O PROJECT 2027 passa a se chamar NEXVITA. Parte da 1.2.1, sem reconstruir o app: endereço, contas, senhas, históricos, preferências, pontuação, funcionalidades gratuitas e proteções de menores continuam os mesmos.

## O que muda para quem usa

- **Nome e marca.** NEXVITA em todas as telas, na página inicial, no ícone, na abertura, nas notificações, nos e-mails, no PDF e nos arquivos baixados. Durante a transição aparece "NEXVITA — anteriormente PROJECT 2027", e quem já usava o app vê um aviso que explica a mudança. Ver [`marca-nexvita.md`](marca-nexvita.md).
- **Assistente.** Pediu para criar um lembrete, tarefa ou compromisso? O cartão de confirmação aparece sempre, mesmo quando a IA responde só com texto. Duas coisas na mesma frase viram dois cartões, e "toda segunda" vira repetição. Nada é gravado sem o toque em Confirmar.
- **Lembretes.** Os que a pessoa marcou avisam a qualquer hora, também durante o período de sono e na véspera. Quem não quer aviso escolhe "Sem lembrete". O padrão continua 30 minutos antes.
- **Treino.** Dias anteriores ao cadastro não aparecem mais como treino perdido.
- **Google Agenda e IA.** Os eventos do Google só vão para a IA externa com uma autorização à parte, em Ajustes › Assistente, desligada por padrão. No modo básico eles continuam nas respostas, montadas no próprio app.
- **Política de Privacidade.** Reescrita conforme o tratamento real dos dados, com o que é lido do Google, para quê, por quanto tempo e como desconectar.
- **Abertura.** O servidor das telas fica acordado com mais frequência: quem abre o app depois de um tempo parado espera menos.

## Para quem administra

- **Cópias de segurança em duas etapas**, no lugar de quatro: criar e guardar os dois arquivos; conferir os dois juntos. As provas exigidas são as mesmas. Ver [`recuperacao-de-desastre.md`](recuperacao-de-desastre.md).
- **Dois endereços ao mesmo tempo**, prontos para uma futura troca de domínio e desligados por padrão. Ver [`dominio-e-continuidade.md`](dominio-e-continuidade.md).
- **Verificação do Google:** roteiro, textos e vídeo em [`verificacao-do-google.md`](verificacao-do-google.md).
- **Bibliotecas** atualizadas, sem falhas conhecidas em `npm audit`. O pacote `ws` saiu: não era usado.

## Velocidade

Na hospedagem, as telas e as rotas internas rodam em servidores separados, e cada um dorme alguns minutos depois do último uso. A visita dos lembretes, a cada 15 minutos, só acordava o das rotas. Agora ela também abre a tela Hoje por dentro, sem entrar em conta nenhuma (`src/lib/warm-up.ts`).

Receitas e o painel Sistema tinham um limite de tempo próprio, e por isso rodavam em servidores só deles, que ligavam do zero. O limite próprio saiu de todas as telas e rotas; um teste impede que volte.

O que continua igual: o banco gratuito dorme depois de 5 minutos sem uso e leva cerca de meio segundo para acordar. As consultas da tela Hoje não são a causa: somam 4 ms com o banco acordado e cerca de 0,1 s logo depois de ele acordar.

## Banco de dados

Uma migração, que só acrescenta colunas (`drizzle/0031_google_na_ia.sql`): a autorização para usar eventos do Google na IA. Ela roda sozinha na publicação, antes do código novo. A versão 1.2.1 funciona com o banco já atualizado.

## Publicar

1. Ponto de restauração do banco e retrato das contagens ([`reversao.md`](reversao.md)).
2. Trocar `LEGAL_UPDATED` em `src/app/(site)/_components/legal.tsx` pela data da publicação.
3. Avisar as pessoas sobre o nome e a política, com antecedência.
4. Juntar na branch principal; a Vercel publica.
5. Conferir: entrar com senha, código e Google; Hoje; água; treino; compromisso com lembrete; assistente; PDF; e-mail; notificação; painel; página inicial.

## Voltar à 1.2.1

Promova a publicação anterior na Vercel ([`reversao.md`](reversao.md), item 2). O nome volta a ser o anterior, e os dados ficam como estão. Quem estiver com o app aberto continua salvando, na ida e na volta: a tela se recarrega sozinha na versão que está no ar. Um cuidado: compromissos salvos com "Sem lembrete" na 1.3 avisam um minuto depois do início na 1.2.1, e a sincronização deles com o Google pode ser recusada até que o lembrete seja escolhido de novo.
