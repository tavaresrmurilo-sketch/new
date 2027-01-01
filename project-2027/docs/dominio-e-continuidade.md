# Troca de domínio e continuidade do endereço antigo

O endereço oficial é `https://project-2027-app.vercel.app`. A mudança de nome para NEXVITA **não** troca o endereço. Este documento diz o que aconteceria numa troca, o que já está preparado e como voltar atrás. Nada aqui acontece sozinho: a troca depende de uma decisão e de duas variáveis na hospedagem.

## O que não depende do endereço

Contas, senhas, históricos, preferências, pontuação, ranking, vínculos de família e planos ficam no banco. Eles são os mesmos em qualquer endereço do app: trocar o domínio não muda nem move nenhum dado.

## O que fica preso ao endereço

| O quê | No endereço antigo | No endereço novo |
|---|---|---|
| Sessão aberta | Continua aberta | Entrar uma vez, com a mesma conta e senha |
| Ícone na tela inicial | Continua abrindo o app | Adicionar de novo pelo endereço novo |
| Notificações | Continuam chegando | Ativar uma vez. Quem ficar com os dois ícones recebe em dobro: desligue em um deles |
| Registros feitos sem internet | São enviados quando a conexão volta, pelo mesmo ícone | Não passam de um endereço para o outro: abra o ícone antigo com internet antes de apagá-lo |
| Entrar com o Google e Google Agenda | Continuam, se o endereço de retorno antigo ficar cadastrado no Google Cloud | Funcionam depois de cadastrar os endereços de retorno novos. Quem já conectou a agenda não precisa reconectar |
| Face ID do painel | Continua valendo | Cadastrar o aparelho de novo, com um código de recuperação ou o token |
| Links de e-mails e convites já enviados | Continuam funcionando | Os novos já saem com o endereço novo |
| Google Search Console e verificação da marca | O domínio antigo continua verificado | Verificar o domínio novo e pedir a verificação da marca outra vez |

## O que o app já faz

Com `APP_URL` no endereço novo e `APP_URL_ANTERIOR` no antigo, a mesma publicação responde nos dois:

- entrar com o Google e conectar a agenda voltam para o endereço em que a pessoa estava;
- o painel usa a passkey do endereço em uso, e cada passkey fica guardada com o endereço em que foi criada;
- e-mails, convites, mapa do site e o endereço preferido para os buscadores usam o novo;
- um endereço que não seja um dos dois é tratado como o oficial: o cabeçalho do pedido nunca cria um endereço.

Sem `APP_URL_ANTERIOR`, que é a situação de hoje, nada disso muda o comportamento. Testes: `tests/integration/dois-enderecos.test.ts`.

## Passo a passo, depois da decisão

1. Conferir o nome (marca registrada, empresas da mesma área) **antes** de comprar qualquer domínio.
2. Criar um ponto de restauração do banco e anotar a publicação no ar ([`reversao.md`](reversao.md)).
3. Registrar o domínio no nome do titular do app, com renovação automática e verificação em duas etapas na conta.
4. Na Vercel, **Settings › Domains**, adicionar o domínio ao mesmo projeto. Não remover o endereço `vercel.app` e não ligar o redirecionamento dele: é ele que mantém vivos os ícones instalados, as notificações e as sessões.
5. No Google Cloud, **Clientes**, acrescentar `https://NOVO/api/auth/google/callback` e `https://NOVO/api/google/callback`, sem apagar os antigos. Em **Branding**, incluir o domínio autorizado, a página inicial e a política no endereço novo.
6. No Search Console, verificar o domínio novo.
7. Na Vercel, definir `APP_URL=https://NOVO` e `APP_URL_ANTERIOR=https://project-2027-app.vercel.app`, e publicar.
8. No agendador externo, trocar o endereço das visitas (o antigo também continua servindo).
9. Conferir nos dois endereços: entrar com senha, com código e com o Google; conectar a agenda; receber uma notificação; abrir o painel; abrir um link de e-mail.
10. Avisar as pessoas dentro do app e por e-mail, com a data e o que muda. Manter os dois endereços por tempo indeterminado: o antigo não tem custo.

## Como voltar atrás

Devolver `APP_URL` ao endereço antigo, remover `APP_URL_ANTERIOR` e publicar. Os dados não mudam, porque a troca não toca no banco. Quem tiver instalado pelo endereço novo volta a usar o antigo; enquanto o domínio novo estiver ligado ao projeto, ele continua abrindo o app.

## O que não fazer

- Renomear a pasta `project-2027` do repositório: a Vercel publica a partir dela.
- Trocar os nomes internos (`p27_session`, `p27-*`, `.p27`): eles guardam sessões, dados do aparelho e cópias de segurança. Ver [`marca-nexvita.md`](marca-nexvita.md).
- Trocar `APP_SECRET` junto com o domínio: isso encerraria todas as sessões e desconectaria o Google Agenda.
