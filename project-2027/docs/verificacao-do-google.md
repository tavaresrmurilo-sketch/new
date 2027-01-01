# Verificação do Google (login e Google Agenda)

O que o NEXVITA pede ao Google, o que já está atendido no app, a ordem dos passos e os textos prontos para colar. Os nomes das telas seguem o Google Auth Platform (Google Cloud Console). Regras conferidas nas páginas do Google em 01/01/2027.

## O que o app pede

| Função | Permissões | Tipo | Precisa de verificação? |
|---|---|---|---|
| Entrar com o Google | `openid`, `email`, `profile` | básicas | Só a da marca, para o Google mostrar o nome e o logotipo |
| Google Agenda (opcional, à parte) | `openid`, `email`, `https://www.googleapis.com/auth/calendar.events.owned` | sensível | Sim: marca e acesso a dados |

Enquanto a marca não é verificada, a tela do Google mostra o endereço do site no lugar do nome. O login funciona do mesmo jeito.

**Por que `calendar.events.owned`.** Até a versão 1.2.1, o app pedia `calendar.events`, que alcança também as agendas que outras pessoas compartilharam. O app só usa a agenda principal da própria pessoa, e o Google exige pedir a menor permissão que atende. Todos os métodos usados (listar, ler, criar, alterar, substituir e apagar eventos) aceitam a permissão menor. Quem já conectou continua conectado. Para voltar a pedir a permissão antiga, defina `GOOGLE_CALENDAR_SCOPE=todas` na Vercel e faça um novo deploy.

## O que o Google exige e onde está atendido

| Exigência | Onde está | Situação |
|---|---|---|
| Página inicial pública, com o nome do app, o que ele faz e o link da política | `/`, com a pergunta "Para que serve conectar a minha conta Google?" | Atendida na 1.3 |
| O mesmo nome na página inicial e na tela do Google | NEXVITA nos dois | Depende de publicar a 1.3 e de mudar o nome no Google |
| Política de privacidade com leitura, uso, guarda, compartilhamento, exclusão e a declaração de uso limitado | `/privacidade#google`, em português e em inglês | Atendida na 1.3 |
| Aviso dentro do app, logo antes do pedido de acesso | Ajustes → Integrações, bloco "Antes de conectar", acima do botão | Atendida na 1.3 |
| Só as permissões necessárias | `calendar.events.owned` no lugar de `calendar.events` | Atendida na 1.3 |
| Botões no padrão do Google | `src/components/ui/google-button.tsx`: logotipo, cores, medidas e letra oficiais, claro e escuro | Atendida na 1.3 |
| Ajuda sobre como ver, desconectar e apagar os dados | Ajuda → "Conectar ou desconectar o Google Agenda" | Atendida na 1.3 |
| Chaves de acesso cifradas | AES-256-GCM no banco; a desconexão cancela o acesso no Google e apaga as chaves | Já atendida |
| Dados da agenda fora do treinamento de IA e só enviados com autorização | Opção separada, desligada por padrão e só para adultos, em Ajustes → Assistente | Atendida na 1.3 |
| Proteção contra ordens escondidas no texto dos eventos | `src/lib/ai/outside-text.ts`, a regra no `prompt.ts`, a confirmação de toda alteração e respostas sem links externos | Atendida na 1.3 |
| Cliente de produção sem endereços de teste | Google Auth Platform → Clientes: só os dois endereços de retorno oficiais | Conferir no console |
| Endereço registrado em seu nome no Search Console | `public/googlefea07aee0ace926d.html` e a propriedade do tipo "Prefixo do URL" | Conferir no Search Console |
| Contatos do projeto atualizados | Google Auth Platform → Marca → contato do desenvolvedor | Conferir no console |

## O que a mudança de nome altera

- **Não muda:** o cliente OAuth, o segredo, os endereços de retorno e as permissões já dadas. Ninguém precisa entrar de novo por causa do nome.
- **Muda:** o nome e o logotipo da tela do Google, que só aparecem depois de uma nova verificação da marca. Até lá, continua valendo o que o Google mostra hoje.
- **Ordem certa:** primeiro a versão com o nome NEXVITA no ar, depois o nome novo no Google. A página inicial precisa mostrar o mesmo nome da tela de consentimento.
- **Domínio:** trocar o endereço da página inicial ou o de retorno pede outra verificação. Se houver planos de usar um domínio próprio, decida antes de enviar. O Google exige uma página inicial num domínio verificado e seu, e há relatos de recusa de endereços gratuitos (`vercel.app`, `netlify.app`, `github.io`) por "página inicial não registrada em seu nome", mesmo com o Search Console confirmado.

## Passo a passo, na ordem

1. **Publique a 1.3** e abra a página inicial sem entrar na conta: nome, descrição e links da política e dos termos.
2. **Search Console:** com a mesma conta Google que é dona (ou editora) do projeto no Google Cloud, confira se o endereço exato aparece como verificado. Não remova o arquivo de confirmação.
3. **Público-alvo (Audience):** tipo *Externo* e status **Em produção**. Em *Teste*, só as contas da lista de testes têm acesso, e o da agenda expira em 7 dias. Esse passo não depende do nome: pode ser feito antes da publicação. As autorizações dadas em *Teste* continuam expirando: quem conectou antes precisa tocar em **Conectar de novo** uma vez.
4. **Clientes (Clients):** deixe só os endereços de retorno de produção, `/api/auth/google/callback` e `/api/google/callback`. Endereços de teste ficam em outro projeto.
5. **Marca (Branding):** preencha os campos da tabela abaixo e salve. As mudanças ficam como **rascunho** (*Draft Branding*) até a verificação.
6. **Verificar a marca (*Verify Branding*):** a análise automática costuma levar minutos. Sem resultado automático, vira análise manual, de 2 a 3 dias úteis. Não edite os campos durante a análise.
7. **Publicar a marca (*Publish branding*):** com o resultado positivo, publique em até 7 dias. Depois disso, o resultado perde a validade e é preciso verificar de novo.
8. **Acesso a dados (Data access):** deixe só `openid`, `email`, `profile` e `.../auth/calendar.events.owned`, e remova `.../auth/calendar.events`. Cole a justificativa.
9. **Central de verificação (Verification Center):** envie o pedido com o link do vídeo e até três links de documentação (a página inicial, `/privacidade#google` e `/termos`). Só é aceito com a marca já publicada. A análise leva até 10 dias.
10. **Acompanhe o e-mail** de suporte e o de contato do desenvolvedor: o Google pergunta por lá, e o processo para enquanto espera a resposta.

### Campos da marca

| Campo | Valor |
|---|---|
| Nome do app | `NEXVITA` |
| Logotipo | quadrado de 120 × 120 px, até 1 MB, gerado de `public/icons/icon.svg` |
| Página inicial | endereço público do app, sem nada depois da barra |
| Política de privacidade | endereço do app + `/privacidade` |
| Termos de serviço | endereço do app + `/termos` |
| Domínios autorizados | o domínio do app |
| E-mail de suporte e contato do desenvolvedor | um e-mail que você acompanha |

### Justificativa da permissão (em inglês)

> NEXVITA (formerly PROJECT 2027) is a health and daily routine planner. Users see workouts, meals, sleep and appointments on one timeline. With `calendar.events.owned` the app (1) reads the events of the period the user is viewing on their primary calendar, to show them next to workouts and meals, and (2) creates, updates and deletes only the events the user explicitly chooses to send from NEXVITA ("Enviar para o Google Agenda"). Each of those events carries a private extended property, so the app never changes other events.
>
> Narrower scopes are not sufficient: `calendar.events.owned.readonly` and `calendar.events.freebusy` cannot write the appointments the user sends, and `calendar.app.created` only reaches secondary calendars created by the app, so the user would not see the events of their own calendar. We do not request `calendar.events`, because the app never uses calendars shared by other people, and we do not request calendar settings, sharing or any other Google data.
>
> Events are fetched on demand and are not stored in our database. Tokens are encrypted. Users can disconnect at any time, which revokes the access at Google and deletes the tokens. Google user data is not sold, not used for ads and not used to train AI models. It is sent to our AI provider only if an adult user turns on a separate, off-by-default permission.

## Vídeo de demonstração

Um vídeo **não listado** no YouTube, com uma conta sem dados reais. O Google pede a tela de consentimento **em inglês** (o idioma fica no canto inferior esquerdo) e o processo inteiro, sem cortes:

1. Página inicial, com o nome NEXVITA e o endereço visíveis.
2. **Entrar com o Google**, mostrando a tela do Google.
3. **Ajustes → Integrações**: o bloco "Antes de conectar" e o botão **Conectar Google Agenda**.
4. A tela de consentimento inteira: nome do app, a permissão da agenda (a mesma do pedido) e, na barra de endereço, o `client_id`.
5. Aceitar e voltar ao app: a mensagem de conectado.
6. **Leitura:** um evento criado no Google aparece na Agenda e no Hoje.
7. **Escrita:** criar um compromisso com **Enviar para o Google Agenda** ligado e mostrá-lo no Google. Depois, alterar o horário e apagar.
8. **IA:** em **Ajustes → Assistente**, a opção "Incluir eventos do Google Agenda" desligada.
9. **Encerrar:** Desconectar, e a seção 6 da política de privacidade.

## Se não quiser verificar agora

O Google não obriga a verificação de apps usados por poucas pessoas, todas conhecidas de quem administra, com limite de 100 contas. O login continua funcionando. Quem conectar a agenda vê o aviso de "app não verificado" e precisa tocar em **Avançado** para continuar. Mesmo assim, deixe o status **Em produção**, porque em *Teste* a conexão cai a cada 7 dias.

## Depois da aprovação

- A tela do Google passa a mostrar NEXVITA e o logotipo, e o aviso de "app não verificado" deixa de aparecer ao conectar a agenda.
- Confira o login, a leitura e o envio de um compromisso. **Administração → Sistema** resume o estado da integração.
- Nova permissão, novo nome, novo logotipo ou novo domínio pedem outra verificação. A anterior continua valendo até a nova ser aprovada.

## Fontes

Documentação do Google: [verificação da marca](https://developers.google.com/identity/protocols/oauth2/production-readiness/brand-verification), [permissões sensíveis](https://developers.google.com/identity/protocols/oauth2/production-readiness/sensitive-scope-verification), [exigências da verificação](https://support.google.com/cloud/answer/13464321), [campos da marca](https://support.google.com/cloud/answer/15549049), [nome e identidade](https://support.google.com/cloud/answer/13804963), [quando a verificação não é necessária](https://support.google.com/cloud/answer/13464323), [padrão dos botões](https://developers.google.com/identity/branding-guidelines), [cliente de produção](https://developers.google.com/identity/verification/authentication-policy-compliance), [permissões do Google Agenda](https://developers.google.com/workspace/calendar/api/auth), [política de dados do usuário](https://developers.google.com/terms/api-services-user-data-policy) e [política do Google Workspace](https://developers.google.com/workspace/workspace-api-user-data-developer-policy).
