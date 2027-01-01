# Recuperação em caso de perda da infraestrutura

O que fazer se a Vercel, a Neon, o GitHub ou uma das chaves do NEXVITA se perderem. Para desfazer uma publicação com problema, o caminho é mais curto: [`reversao.md`](reversao.md).

## O que precisa estar guardado fora do servidor

| O quê | De onde sai | Onde guardar | Quando refazer |
|---|---|---|---|
| **Cópia das chaves** (`nexvita-chaves-AAAA-MM-DD-HHhMM.html`) | Administração › Cópias, etapa 1 | Nuvem pessoal ou pen drive | Sempre que uma chave mudar (o painel avisa) |
| **Senha dessa cópia** | Escolhida ou gerada na criação | Gerenciador de senhas ou papel, **longe** do arquivo | Junto com a cópia |
| **Cópia do banco** (`nexvita-banco-AAAA-MM-DD-HHhMM.p27`) | Administração › Cópias, etapa 1 | Nuvem pessoal ou computador, em lugar diferente da cópia das chaves | Uma por semana (o painel avisa depois de 7 dias) |
| **`ADMIN_SETUP_TOKEN`** | Vercel | Gerenciador de senhas | Quando for trocado |
| **Este guia** | Este arquivo | Junto com as cópias | Quando mudar |

As cópias feitas antes da versão 1.3 têm nomes que começam com `project-2027-`. Elas continuam valendo, com a mesma senha: não é preciso refazer nada por causa da mudança de nome.

O procedimento inteiro tem duas etapas, na mesma tela:

1. **Criar e guardar.** O que falta já vem marcado. Um botão cria os dois arquivos, e cada um tem o seu botão de guardar. Se o arquivo das chaves já existe e continua atual, só a cópia do banco é criada, sem senha e sem token.
2. **Conferir.** Escolha os dois arquivos juntos (ou um de cada vez) e traga a senha do seu app de senhas. O app reconhece qual arquivo é qual.

Depois disso, a rotina é só a cópia semanal do banco: um botão para criar, outro para conferir.

Regras simples:

- **Confira cada cópia** logo depois de guardar, na mesma tela. Uma cópia que ninguém abriu não conta. A tela mostra a situação de cada arquivo nas duas etapas, diz quando está tudo pronto e, enquanto faltar algo, diz o que é e o que houve na última tentativa.
- **Abrir o arquivo das chaves fora do app não vale como conferência:** é para uma emergência, e o painel não fica sabendo.
- **Nunca apague a única cópia de uma chave.** Ao trocar uma chave, só descarte a anterior depois que a nova cópia estiver conferida.
- **A cópia do banco tem dados pessoais de todas as contas.** Não envie a ninguém. Apague as cópias com mais de 30 dias: quem excluiu a conta não pode continuar existindo em arquivos antigos.
- Cópia das chaves e senha juntas abrem tudo. Separe os dois.

## O que se perde em cada caso

| Perda | Efeito | O que recupera |
|---|---|---|
| Publicação com defeito | App com problema, dados intactos | [`reversao.md`](reversao.md) |
| Dados apagados por engano, há menos de 6 horas | Parte dos dados | Branch da Neon com horário anterior ([`reversao.md`](reversao.md), item 4) |
| Banco (Neon) | App fora do ar | [Caso A](#caso-a-perdi-o-banco) |
| Hospedagem (Vercel) | App fora do ar, banco intacto | [Caso B](#caso-b-perdi-a-hospedagem) |
| Tudo (contas invadidas ou encerradas) | App fora do ar | Casos A e B, nesta ordem |
| GitHub | Não dá para publicar | [Caso C](#caso-c-perdi-o-repositório) |
| `DATA_ENCRYPTION_KEY`, sem cópia | **Diário, conversas, saúde, suporte, tarefas e compromissos ficam ilegíveis para sempre** | Nada. Por isso o app só liga a proteção depois de conferir a cópia |
| `APP_SECRET`, sem cópia | Todos entram de novo; o aplicativo autenticador, os códigos de recuperação do painel e a conexão com o Google Agenda precisam ser refeitos. Senhas, passkeys e dados continuam valendo | Defina uma nova e refaça essas partes |
| `VAPID_*`, sem cópia | Cada pessoa precisa ativar as notificações de novo | Gere outro par (`npm run vapid`) |
| Senha da cópia das chaves | Aquele arquivo não abre mais | Com o servidor no ar, crie outra cópia. Sem o servidor, nada |

Chaves da Brevo, do Google, da Cloudflare e do agendador não entram na cópia: cada serviço emite uma nova em minutos.

## Antes de começar

1. Se houver suspeita de invasão, siga primeiro o [plano de incidentes](protecao-de-dados/plano-de-incidentes.md): preserve os registros e troque os acessos antes de recuperar.
2. Use um computador de confiança, com Node.js 20.9 ou mais novo e uma cópia deste repositório.
3. Abra a cópia das chaves no navegador do computador e digite a senha. Ela funciona sem internet. Pelo terminal: `npm run chaves:abrir -- caminho/da/copia.html`.

## Caso A: perdi o banco

1. Crie um PostgreSQL 16 ou mais novo, vazio (por exemplo, outro projeto gratuito da Neon, na região de São Paulo). Copie o endereço de conexão **direta** (sem `-pooler`).
2. Na pasta `project-2027`, instale e restaure:

   ```bash
   npm ci
   export DATABASE_URL='endereço do banco novo'
   export DATA_ENCRYPTION_KEY='valor que está na cópia das chaves'
   npm run banco:restaurar -- caminho/da/copia.p27
   ```

   O comando cria as tabelas, confere o arquivo inteiro antes de gravar, devolve todos os registros e compara cada tabela com a cópia. Se algo falhar, nada fica pela metade. Ele se recusa a escrever em um banco que já tenha contas ou que seja de outro sistema.
3. Na Vercel, troque `DATABASE_URL` (e `DATABASE_URL_UNPOOLED`) pelo banco novo e publique de novo.
4. Confira: `/api/health`, entrar com a sua conta, abrir o diário e Administração › Cópias.

Depois da restauração, todos precisam entrar de novo: as sessões abertas não vão para a cópia, de propósito. Também ficam de fora códigos e links de uso único, limites de tentativas, registros de erro e o cache de códigos de barras.

O que foi feito depois da última cópia do banco não volta. Avise as pessoas se isso as afetar.

**Refaça as exclusões.** Contas excluídas depois da data da cópia voltam a existir, e o app não tem como saber quais são. Antes de reabrir o acesso:

1. Exclua em Administração › Usuários as contas de quem pediu a exclusão pelo suporte ou por e-mail nesse intervalo.
2. Publique um comunicado com a data da cópia: quem excluiu a conta depois dela precisa excluir de novo ou pedir pelo contato da Política de Privacidade.
3. Registre o que foi feito. Se houver dúvida sobre uma conta, trate como excluída e fale com a pessoa pelo e-mail dela.

Cópias semanais mantêm esse intervalo pequeno.

## Caso B: perdi a hospedagem

1. Crie o projeto em outra conta da Vercel (ou em outro servidor que rode Next.js), apontando para o repositório, com **Root Directory** em `project-2027`.
2. Cadastre as variáveis de produção:
   - da cópia das chaves: `APP_SECRET`, `DATA_ENCRYPTION_KEY`, `DATA_ENCRYPTION_KEYS_OLD` (se houver) e `VAPID_*`;
   - do banco: `DATABASE_URL` e `DATABASE_URL_UNPOOLED`;
   - novas, geradas na hora: `CRON_SECRET` e `ADMIN_SETUP_TOKEN` (`npm run secret`);
   - emitidas de novo em cada serviço: `BREVO_API_KEY`, `GOOGLE_CLIENT_SECRET`, `CLOUDFLARE_API_TOKEN`;
   - as demais (`EMAIL_FROM`, `APP_URL`, `PRIVACY_CONTACT`...), conforme o [README](../README.md#todas-as-variáveis);
   - `DATA_ENCRYPTION=ativa`, se a proteção dos dados estava ligada.
3. Publique e confira `/api/health`.
4. Atualize o agendador de lembretes (cron-job.org) com o novo `CRON_SECRET` e, se mudar, o novo endereço.
5. **Se o endereço do app mudar:** as passkeys do painel são presas ao endereço antigo. Entre com um código de recuperação, o aplicativo autenticador ou o `ADMIN_SETUP_TOKEN` e cadastre os aparelhos de novo. Atualize também os endereços de retorno do login com Google, e avise as pessoas para reinstalar o app e reativar as notificações.

## Caso C: perdi o repositório

O código também existe em cada computador com um `git clone` e nas publicações da Vercel (**Deployments › Source**). Crie um repositório novo, envie uma dessas cópias e reconecte o projeto da Vercel. Vale baixar um ZIP do repositório a cada versão importante e guardar com as cópias.

## Trocar a chave de dados

Só é necessário se a `DATA_ENCRYPTION_KEY` vazar.

1. Gere a chave nova (`npm run secret`) e coloque-a em `DATA_ENCRYPTION_KEYS_OLD` (aceita várias, separadas por vírgula). Publique: por enquanto ela só fica disponível.
2. Em Administração › Cópias, crie e confira uma cópia das chaves. Ela já leva a nova, e o app só aceita usar uma chave que tenha cópia conferida.
3. Na Vercel, troque as duas de lugar: a nova em `DATA_ENCRYPTION_KEY`, a antiga em `DATA_ENCRYPTION_KEYS_OLD`. Publique, crie e confira outra cópia das chaves e uma nova cópia do banco.
4. A tarefa diária converte os dados para a chave nova. Remova a antiga da Vercel somente quando o painel não mostrar mais dados com ela **e** as cópias do banco feitas com ela já tiverem sido apagadas: cada arquivo `.p27` abre só com a chave do dia em que foi criado.

Se a remoção for cedo demais, a publicação é recusada: o app confere, no build, se as chaves que ainda abrem dados estão no servidor.

## Formato dos arquivos

Para abrir as cópias mesmo que este app não exista mais.

**Chaves (`.html`).** O bloco `<script type="application/json" id="dados">` traz `formato`, `versao`, `criadoEm`, `iteracoes`, `sal`, `iv` e `dados` (os três últimos em base64url).

- Chave: PBKDF2-HMAC-SHA512 da senha (sem espaços nas pontas, normalizada em NFKC), com o `sal` e `iteracoes`, 32 bytes.
- Conteúdo: AES-256-GCM; os 16 últimos bytes de `dados` são o selo.
- Dado autenticado: `formato|versao|criadoEm|iteracoes|sal|iv`, em texto.
- Resultado: JSON com `NOME: valor`.

**Banco (`.p27`).** `P27BANCO1` e uma quebra de linha; 4 bytes com o tamanho do cabeçalho (big-endian); cabeçalho JSON (`criadoEm`, `kid`, `sal`, `iv`, `app`, `migracoes`, `colunas`); conteúdo cifrado; selo de 16 bytes.

- Chave: HKDF-SHA256 da `DATA_ENCRYPTION_KEY` (32 bytes em base64), com o `sal` e o contexto `p27:copia-do-banco:v1`, 32 bytes.
- Conteúdo: AES-256-GCM sobre um gzip; o dado autenticado é tudo o que vem antes do conteúdo.
- Resultado: uma linha por registro, `tabela<TAB>{json do registro}`; a última, `#fim`, traz a contagem e o resumo (SHA-256) de cada tabela.

**Textos cifrados dentro do banco.** `p27c1.<chave>.<base64url>`, em que o último trecho é `iv` (12 bytes), selo (16) e conteúdo.

- Identificador da chave: 8 primeiros caracteres de base64url(SHA-256(`p27:dados:v1:kid:` + chave)).
- Chave: HKDF-SHA256 da `DATA_ENCRYPTION_KEY`, sal `p27:dados:v1`, contexto `pessoa:<id da pessoa>` ou `coluna:<tabela.coluna>`, 32 bytes.
- Conteúdo: AES-256-GCM; dado autenticado `p27c1|<chave>|<tabela.coluna>|<contexto>`. Em campos JSON e listas, o conteúdo é o JSON original.
- As colunas protegidas e o tipo de cada uma estão em `src/lib/db/schema.ts`.

## Ensaios

Repita o ensaio a cada seis meses e sempre que o formato das cópias mudar: `npm run test:integracao -- tests/integration/copias.test.ts` faz a perda total e a recuperação em um banco separado, comparando todas as linhas.

- **22/12/2026, banco de teste com um ano de histórico:** as migrations novas não mudaram nenhuma linha que já existia. Conversão, volta ao original e nova conversão terminaram sem falhas. A cópia cifrada foi restaurada em um banco vazio e ficou idêntica, tabela por tabela. Com a chave errada ou um byte alterado, a cópia é recusada. Um banco que já tem contas não é sobrescrito.
- **22/12/2026, volta de versão:** a versão anterior (`025947b`) rodou no banco já migrado, com a criptografia desligada, e passou nos testes de uso dela: entrar, painel, agenda, diário, treino, evolução e notificações.
- **22/12/2026, cópia isolada do banco oficial:** o mesmo roteiro, numa branch da Neon com os dados de duas horas antes, o que também testou a volta no tempo. As migrations não mudaram nenhuma linha que já existia. Os textos foram cifrados e decifrados sem falhas e voltaram idênticos. A cópia cifrada foi restaurada em um banco vazio, idêntica tabela por tabela. Só contagens e resumos foram lidos, e a branch foi apagada no fim.
