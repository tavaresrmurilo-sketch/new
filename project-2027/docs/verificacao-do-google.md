# Verificação do Google (login e Google Agenda)

O que o NEXVITA pede ao Google, como preparar a verificação e os textos prontos para colar. Os nomes das telas seguem o Google Auth Platform (Google Cloud Console).

## O que o app pede

| Função | Permissões | Tipo | Precisa de verificação? |
|---|---|---|---|
| Entrar com o Google | `openid`, `email`, `profile` | básicas | Só a da marca, para o Google mostrar o nome e o logotipo |
| Google Agenda (opcional, à parte) | `openid`, `email`, `https://www.googleapis.com/auth/calendar.events` | sensível | Sim: marca e acesso a dados |

Enquanto a marca não é verificada, a tela do Google mostra o endereço do site no lugar do nome. O login funciona do mesmo jeito.

## O que a mudança de nome altera

- **Não muda:** o cliente OAuth, o segredo, os endereços de retorno e as permissões já dadas. Ninguém precisa entrar de novo por causa do nome.
- **Muda:** o nome e o logotipo da tela do Google, que só aparecem depois de uma nova verificação da marca. Até lá, continua valendo o que o Google mostra hoje.
- **Ordem certa:** primeiro a versão com o nome NEXVITA no ar, depois o nome novo no Google. A página inicial precisa mostrar o mesmo nome da tela de consentimento.
- **Domínio:** trocar o endereço da página inicial ou o de retorno pede outra verificação. Se houver planos de usar um domínio próprio, decida antes de enviar.

## Antes de enviar

1. **Página inicial:** pública, com o nome NEXVITA, o que o app faz, para que serve a conta Google (há uma pergunta sobre isso em "Dúvidas") e o link da política de privacidade. Já atendido pela versão 1.3.
2. **Política de privacidade:** a seção 6 (`/privacidade#google`) descreve o que é lido, guardado, compartilhado e apagado, com a declaração de uso limitado em português e em inglês. Já atendido pela versão 1.3.
3. **Propriedade do endereço no Search Console:** com a mesma conta Google que é dona do projeto no Google Cloud, abra a propriedade do tipo "Prefixo do URL" com o endereço exato da página inicial e confira se ela aparece como verificada. O arquivo de confirmação fica em `public/googlefea07aee0ace926d.html` e não pode ser removido.
4. **Endereço em `vercel.app`:** o domínio principal é da Vercel, e há relatos de recusa da marca por "página inicial não registrada em seu nome", mesmo com o Search Console confirmado. O caminho mais seguro é um domínio próprio.

## Marca (Branding)

| Campo | Valor |
|---|---|
| Nome do app | `NEXVITA` |
| Logotipo | quadrado de 120 × 120 px, gerado de `public/icons/icon.svg` |
| Página inicial | endereço público do app, sem nada depois da barra |
| Política de privacidade | endereço do app + `/privacidade` |
| Termos de serviço | endereço do app + `/termos` |
| Domínios autorizados | o domínio do app |
| E-mail de suporte e contato do desenvolvedor | um e-mail que você acompanha: o Google responde por ele |

## Público-alvo (Audience)

Mude o status de **Teste** para **Em produção**. Em *Teste*, o acesso à agenda expira em 7 dias. As autorizações dadas em *Teste* continuam expirando, então quem conectou antes precisa tocar em **Conectar de novo** uma vez.

## Acesso a dados (Data access)

Deixe só `openid`, `email`, `profile` e `.../auth/calendar.events`. O Google pede a justificativa em inglês:

> NEXVITA (formerly PROJECT 2027) is a health and daily routine planner. Users see workouts, meals, sleep and appointments on one timeline. With calendar.events the app (1) reads the events of the period the user is viewing on their primary calendar, to show them next to workouts and meals, and (2) creates, updates and deletes only the events the user explicitly chooses to send from NEXVITA ("Enviar para o Google Agenda"). Each of those events carries a private extended property, so the app never changes other events. A read-only scope would not allow (2). We do not request calendar settings, sharing or any other Google data. Events are fetched on demand and are not stored in our database; tokens are encrypted; users can disconnect at any time, which revokes the access at Google and deletes the tokens. Google user data is not sold, not used for ads and not used to train AI models. It is sent to our AI provider only if an adult user turns on a separate, off-by-default permission.

**Se pedirem um acesso menor:** defina `GOOGLE_CALENDAR_SCOPE=owned` na Vercel, faça um novo deploy e troque a permissão no Google por `https://www.googleapis.com/auth/calendar.events.owned` (só as agendas da própria pessoa). As conexões existentes continuam valendo.

## Vídeo de demonstração

Um vídeo não listado no YouTube, com o app e a tela do Google em inglês quando possível, usando uma conta sem dados reais:

1. Página inicial, com o nome NEXVITA e o endereço visíveis.
2. Entrar na conta e abrir **Ajustes → Integrações → Conectar Google Agenda**.
3. A tela de consentimento inteira: nome do app, permissão da agenda e, na barra de endereço, o `client_id`.
4. Aceitar e voltar ao app: a mensagem de conectado.
5. **Leitura:** um evento criado no Google aparece na Agenda e no Hoje.
6. **Escrita:** criar um compromisso com **Enviar para o Google Agenda** ligado e mostrá-lo no Google. Depois, alterar o horário e apagar.
7. **IA:** em **Ajustes → Assistente**, a opção "Incluir eventos do Google Agenda" desligada.
8. **Encerrar:** Desconectar, e a seção 6 da política de privacidade.

## Depois da aprovação

- A tela do Google passa a mostrar NEXVITA e o logotipo, e o aviso de "app não verificado" deixa de aparecer ao conectar a agenda.
- Confira o login, a leitura e o envio de um compromisso. **Administração → Sistema** resume o estado da integração.
- Nova permissão, novo nome, novo logotipo ou novo domínio pedem outra verificação. A anterior continua valendo até a nova ser aprovada.

## Fontes

Documentação do Google: [verificação da marca](https://developers.google.com/identity/protocols/oauth2/production-readiness/brand-verification), [permissões sensíveis](https://developers.google.com/identity/protocols/oauth2/production-readiness/sensitive-scope-verification), [orientações gerais e página inicial](https://support.google.com/cloud/answer/13804963), [perguntas frequentes](https://support.google.com/cloud/answer/13463817), [permissões do Google Agenda](https://developers.google.com/workspace/calendar/api/auth) e [política de dados do usuário](https://developers.google.com/terms/api-services-user-data-policy).
