# Marca NEXVITA

Desde a versão 1.3 o app se chama **NEXVITA**. Até a 1.2 ele se chamava PROJECT 2027. É o mesmo app, com as mesmas contas, no mesmo endereço.

## Como escrever e mostrar

- O nome é sempre em maiúsculas: NEXVITA. Na logomarca, NEX na cor do texto e VITA em verde.
- Durante a transição, as telas de entrada, a página inicial, a política, os termos, os e-mails, o PDF e Ajustes › Sobre mostram "NEXVITA — anteriormente PROJECT 2027". Quem já usava o app vê um aviso na tela Hoje, que pode ser dispensado e leva à explicação na Ajuda.
- Para encerrar a transição, troque `SHOW_FORMER_NAME` por `false` em `src/lib/brand.ts` e atualize a frase em `public/offline.html`. O teste `tests/unit/brand.test.ts` avisa se algum lugar ficar diferente.
- A identidade visual é a mesma: fundo branco, verde e azul, Times New Roman, o coração azul com o pulso verde e o eletrocardiograma duplo. O pulso desenha a letra N.

## Onde o nome e a marca moram

| O quê | Onde |
|---|---|
| Nome, nome anterior, cores e desenho da marca | `src/lib/brand.ts` (fonte única) |
| Ícones do app, favicon e selo das notificações | `npm run icons` gera `public/icons/` e `src/app/favicon.ico` |
| Abertura do iPhone | `npm run splash` gera `public/splash/` |
| Página sem conexão e service worker | `public/offline.html` e `public/sw.js` (repetem o nome; o teste confere) |
| Imagem dos links compartilhados e telas da página inicial | `public/landing/` |

## O que não mudou de nome, de propósito

Estes nomes são internos, ninguém os vê, e trocá-los quebraria algo de quem já usa o app:

| Nome interno | O que aconteceria se mudasse |
|---|---|
| Cookies `p27_*` | Todo mundo seria desconectado |
| Dados no aparelho `p27-*` | Água e treinos ainda não enviados, cronômetro e preferências do aparelho se perderiam |
| Textos da cifra (`p27enc`, `p27dados`…) | Dados cifrados e conexões do Google Agenda ficariam ilegíveis |
| Cópias de segurança (`.p27`, `p27-chaves`) | Cópias antigas não abririam mais |
| Marca nos eventos do Google Agenda (`p27`) | Compromissos já enviados apareceriam em dobro |
| Endereço `project-2027-app.vercel.app` | Ver [`dominio-e-continuidade.md`](dominio-e-continuidade.md) |
| Pasta `project-2027` do repositório | A hospedagem publica a partir dela |

Os arquivos que o app entrega passam a começar com `nexvita-`. Os antigos, com `project-2027-`, continuam aceitos.

## O que cada pessoa percebe

- **iPhone com o app instalado:** o nome e o ícone da Tela de Início são guardados pelo iOS na instalação. Dentro do app, tudo já aparece como NEXVITA. Para trocar o ícone, é preciso apagá-lo e adicionar de novo; a pessoa entra outra vez e reativa as notificações. Nada se perde, desde que o app tenha sido aberto com internet antes.
- **Android e computador:** o navegador troca o nome e o ícone sozinho, em alguns dias, e pode pedir confirmação.
- **E-mails:** o remetente exibido passa a ser NEXVITA sozinho, mesmo que `EMAIL_FROM` ainda tenha o nome anterior na hospedagem. O endereço de e-mail continua o mesmo.

## Ordem recomendada para oficializar

1. Conferir se o nome pode ser usado (marca registrada e empresas da mesma área).
2. Avisar as pessoas, com antecedência, pelo app e por e-mail.
3. Publicar a versão 1.3 ([`versao-1.3.md`](versao-1.3.md)).
4. Atualizar o nome e o logotipo no Google ([`verificacao-do-google.md`](verificacao-do-google.md)). O Google exige que a página inicial já mostre o mesmo nome, por isso vem depois.
5. Encerrar a transição quando a maioria já conhecer o nome novo.
