# PROJECT 2027

App pessoal de preparação para um atleta de saltos ornamentais: rotina, academia, alimentação, sono, recuperação e evolução esportiva até a volta às piscinas em 2027. Funciona no celular como app instalado (PWA), com os dados na nuvem: não depende de computador ligado.

> **Cuidados de saúde.** A alimentação prioriza comer o suficiente, de forma variada e adequada ao crescimento e ao esporte. O app **não** tem metas de emagrecimento, déficit calórico, jejum, dietas restritivas nem contagem de calorias. Alergias bloqueiam receitas e substituições. Os treinos priorizam técnica, descanso e progressão gradual com supervisão profissional. Nada aqui substitui nutricionista, médico ou treinador.

- [O que tem no app](#o-que-tem-no-app)
- [Publicar na Vercel com Neon](#publicar-na-vercel-com-neon) (passo a passo)
- [Integrações opcionais](#integrações-opcionais): IA, notificações, lembretes, Google Agenda
- [Todas as variáveis](#todas-as-variáveis)
- [Desenvolvimento e testes](#desenvolvimento-e-testes)
- [Segurança e privacidade](#segurança-e-privacidade)
- [Problemas comuns](#problemas-comuns)

## O que tem no app

| Área | O que faz |
|---|---|
| **Hoje** | Saudação, agenda do dia, próxima refeição sugerida, treino do dia, tarefas pendentes, hábitos, prontidão, hidratação, resumo da semana e contagem regressiva configurável. |
| **Agenda** | Calendário, compromissos (com repetição e lembrete), tarefas (prioridade, categoria, repetição), rotina com horários de refeições, academia e sono, e hábitos. Google Agenda opcional. |
| **Treino** | Fichas editáveis por você ou pelo instrutor, sessão com séries, repetições e cargas (salva a cada série), cronômetro de descanso, histórico, evolução de força, biblioteca de exercícios com execução, cuidados de segurança e benefício para os saltos, e recomendações de recuperação. |
| **Nutrição** | Sugestões para café da manhã, lanches, almoço, pré e pós-treino, jantar e ceia conforme seus horários e o treino do dia; geladeira, armário e freezer; "com o que tenho"; receitas com passo a passo e substituições seguras; lista de compras automática; receitas novas com IA (opcional). |
| **Assistente** | Responde "O que posso comer agora?", "O que posso preparar com o que tenho?", "Qual é meu treino de hoje?", "Quais são meus compromissos?", "Como posso organizar meu dia?", "Como foi minha evolução nesta semana?". Cria tarefas, compromissos, refeições planejadas, itens da lista de compras e da geladeira e dias de descanso **somente depois que você confirma**. Sem chave de IA, funciona em modo básico com os seus dados. |
| **Evolução** | Competições e resultados, galeria de medalhas, notas por salto (com descarte da maior e da menor nota), recordes, índices, metas para 2027, diário de treino, relatório semanal e gráficos. |
| **Recuperação** | Sono, check-in de prontidão (energia, dor muscular, humor, estresse), hidratação, dias de descanso e rotinas de mobilidade guiadas. |
| **Ajustes** | Perfil, preparação, rotina, alimentação e alergias, notificações, Google Agenda, link do instrutor, assistente, senha e aparelhos conectados, exportação e exclusão dos dados. |

## Publicar na Vercel com Neon

Você precisa de: conta no GitHub (o código já está no repositório), conta na [Vercel](https://vercel.com) e conta na [Neon](https://neon.tech). Os planos gratuitos bastam.

### 1. Banco de dados (Neon)

Escolha **um** dos caminhos:

- **Pela Vercel (mais simples):** depois de criar o projeto (passo 2), abra **Storage → Create Database → Neon**, conecte ao projeto e marque o ambiente *Production*. A Vercel cria a variável `DATABASE_URL` sozinha (confira em **Settings → Environment Variables**).
- **Direto na Neon:** crie um projeto (região mais próxima, por exemplo São Paulo), clique em **Connect** e copie a *connection string* (`postgresql://...neon.tech/neondb?sslmode=require...`). Ela será a `DATABASE_URL`.

As tabelas são criadas automaticamente a cada deploy: o `vercel.json` manda a Vercel rodar `npm run vercel-build`, que aplica as migrations antes do build. Para menos latência, use nas funções da Vercel a mesma região do banco (**Settings → Functions → Function Region**).

### 2. Projeto na Vercel

1. **Add New… → Project** e importe o repositório do GitHub.
2. Em **Root Directory**, escolha **`project-2027`** (importante: o repositório tem outros projetos na raiz).
3. Framework: **Next.js** (detectado sozinho). Não altere os comandos de build.
4. Em **Environment Variables**, adicione antes do primeiro deploy:

   | Variável | Valor |
   |---|---|
   | `DATABASE_URL` | a connection string da Neon (se não usou a integração do passo 1) |
   | `APP_SECRET` | um segredo com 32+ caracteres: rode `npm run secret` ou `openssl rand -base64 32` |
   | `SIGNUP_CODE` | um código só seu, por exemplo `saltos-2027-xyz` (recomendado) |

5. **Deploy.** O app sai da branch de produção do projeto (normalmente a `main`).

### 3. Primeiro acesso

1. Abra o endereço do projeto (por exemplo `https://project-2027.vercel.app`). Na primeira vez aparece **Vamos começar**: crie a conta principal (com o `SIGNUP_CODE`, se você definiu).
2. Responda o onboarding: atleta e provas, datas da preparação, rotina e dias de academia, alimentação e alergias. Ele pode importar fichas iniciais de treino e hábitos.
3. Depois disso o cadastro fica fechado (ou exige o `SIGNUP_CODE`).

### 4. Instalar no Android

No Chrome, abra o app, toque no menu **⋮ → Instalar app** (ou **Adicionar à tela inicial**). Ele abre em tela cheia, com atalhos para Hoje, Treino, Assistente e Recuperação, e mostra uma tela própria quando estiver sem internet. No iPhone: **Compartilhar → Adicionar à Tela de Início** (iOS 16.4 ou mais novo para notificações).

> **Mudou alguma variável na Vercel?** Ela só vale depois de um novo deploy: **Deployments → ⋯ → Redeploy**.

## Integrações opcionais

Tudo abaixo é opcional. Sem a configuração, o app continua funcionando e mostra em **Ajustes** o que falta, sem botões de enfeite.

### Assistente com IA (Anthropic)

1. Entre no [Claude Console](https://console.anthropic.com), adicione créditos em **Billing** e crie uma chave em **API Keys**.
2. Na Vercel, crie `ANTHROPIC_API_KEY` com a chave e faça Redeploy.
3. No app: **Ajustes → Assistente → Testar conexão**.

Opcionais: `AI_MODEL` (padrão `claude-opus-5-5`; `claude-sonnet-5-5` ou `claude-haiku-5-5` custam menos) e `AI_EFFORT` (`low` por padrão; `medium` ou `high` dão respostas mais elaboradas, porém mais lentas e caras).

O assistente envia ao provedor só o necessário para responder (sua pergunta e os dados do app que ele consultar, como agenda, treinos e refeições). E-mail e senha nunca são enviados. Dá para desligar a IA em **Ajustes → Assistente**: ele volta ao modo básico, sem enviar nada para fora.

**Outro provedor compatível com a API da OpenAI:** defina `AI_PROVIDER=openai`, `AI_API_KEY`, `AI_MODEL` (obrigatório) e, se não for a própria OpenAI, `AI_BASE_URL` (ex.: o endereço `/v1` do provedor).

### Notificações push

1. Em um computador com Node.js 20+ (ou no GitHub Codespaces), dentro de `project-2027`: `npm install` e depois `npm run vapid`.
2. Copie as duas linhas para a Vercel: `VAPID_PUBLIC_KEY` e `VAPID_PRIVATE_KEY`. Opcional: `VAPID_SUBJECT` (`mailto:seu-email` ou o endereço do app). Faça Redeploy.
3. No celular, com o app instalado: **Ajustes → Notificações → Ativar notificações neste aparelho**, permita e toque em **Enviar teste**.

Gere as chaves uma vez só. Se precisar trocá-las, cada aparelho que já tinha ativado se reinscreve sozinho na próxima vez que o app for aberto (o app também confere a inscrição uma vez por dia, para os lembretes voltarem caso o serviço de push a tenha descartado).

### Lembretes no horário (agendador)

As notificações de refeições, academia, compromissos, tarefas, água e sono saem quando um agendador chama o app a cada 5 minutos. O plano gratuito da Vercel só permite agendamentos diários, por isso use um serviço externo gratuito:

1. Gere um segredo (`npm run secret` ou `openssl rand -hex 32`) e crie `CRON_SECRET` na Vercel. Faça Redeploy.
2. Em [cron-job.org](https://cron-job.org), crie uma conta e um **cronjob**:
   - **URL:** `https://SEU-ENDERECO/api/cron/reminders`
   - **Execution schedule:** a cada 5 minutos
   - **Advanced → Headers:** nome `Authorization`, valor `Bearer SEU_CRON_SECRET`
3. Clique em **Test run**: a resposta deve ser `200` com `{"ok":true,...}`.

Além disso, o `vercel.json` já agenda na própria Vercel a rotina diária `/api/cron/daily` (11:00 UTC, 8h em Brasília): limpeza de registros antigos e o resumo da manhã. A Vercel envia o `CRON_SECRET` sozinha nessa chamada. Em **Ajustes → Notificações** aparece quando saiu o último lembrete; você escolhe quais lembretes quer e com quanta antecedência.

### Google Agenda

O app pode mostrar os eventos do Google na agenda e enviar compromissos do app para o Google (opção em cada compromisso).

1. No [Google Cloud Console](https://console.cloud.google.com), crie um projeto (ex.: "PROJECT 2027").
2. **APIs e serviços → Biblioteca:** ative a **Google Calendar API**.
3. **Google Auth Platform** (tela de consentimento OAuth):
   - **Branding:** nome do app e e-mail de suporte.
   - **Público-alvo:** tipo **Externo**. Enquanto estiver em *Teste*, adicione a sua conta Google em **Usuários de teste**.
   - **Acesso a dados:** adicione o escopo `https://www.googleapis.com/auth/calendar.events`.
4. **Clientes → Criar cliente → Aplicativo da Web.** Em **URIs de redirecionamento autorizados**, coloque exatamente `https://SEU-ENDERECO/api/google/callback`.
5. Na Vercel: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` e `APP_URL=https://SEU-ENDERECO` (sem barra no final). Faça Redeploy.
6. No app: **Ajustes → Integrações → Conectar Google Agenda**.

Em modo *Teste*, o Google invalida a autorização a cada 7 dias (você precisaria reconectar toda semana). Para evitar, em **Público-alvo** mude o status para **Em produção**. Como o app não passou pela verificação do Google, aparece um aviso de "app não verificado" ao conectar; por ser o seu próprio app, você pode continuar em **Avançado**.

### Link do instrutor

Em **Ajustes → Instrutor**, gere um link (válido por 7, 30 ou 90 dias) e envie ao professor da academia. Sem criar conta, ele pode criar e editar fichas (exercícios, séries, repetições, cargas e descanso) e ver os treinos das últimas 6 semanas e as melhores marcas. Nada além disso fica visível. O link pode ser revogado a qualquer momento (até 5 ativos).

### Mais contas

Depois da conta principal, o cadastro fica fechado. Com `SIGNUP_CODE` definido, quem tiver o código consegue criar a própria conta (cada conta tem dados totalmente separados).

## Todas as variáveis

Modelo comentado: [`.env.example`](./.env.example).

| Variável | Obrigatória | Para quê |
|---|---|---|
| `DATABASE_URL` | sim | PostgreSQL (Neon na nuvem; qualquer Postgres no computador). |
| `APP_SECRET` | sim | 32+ caracteres. Cifra os tokens do Google e protege valores internos. Não troque depois de conectar o Google. |
| `SIGNUP_CODE` | recomendada | Código de convite para criar contas (inclusive a primeira, se definido antes). |
| `APP_URL` | para Google com domínio próprio | Endereço público, sem barra no final. Na Vercel, o domínio de produção é usado se ela faltar. |
| `ANTHROPIC_API_KEY` (ou `AI_API_KEY`) | não | Liga o assistente e as receitas com IA. |
| `AI_PROVIDER` | não | `anthropic` (padrão) ou `openai` (qualquer API compatível). |
| `AI_MODEL` | não (sim com `openai`) | Modelo. Padrão: `claude-opus-5-5`. |
| `AI_EFFORT` | não | `low` (padrão), `medium`, `high`, `xhigh`, `max`. Só Anthropic. |
| `AI_BASE_URL` | não | Endereço alternativo da API (proxy ou provedor compatível). |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | para notificações | Par gerado com `npm run vapid`. |
| `VAPID_SUBJECT` | não | `mailto:` ou `https://` do remetente. Padrão: `APP_URL`. |
| `CRON_SECRET` | para lembretes | Protege `/api/cron/*`. Enviado como `Authorization: Bearer ...`. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | para Google Agenda | Cliente OAuth "Aplicativo da Web". |
| `E2E_DATABASE_URL` | só testes | Banco descartável dos testes ponta a ponta (nome terminando em `_test`). |

## Desenvolvimento e testes

Requisitos: Node.js 20.9+ e PostgreSQL (local ou Neon).

```bash
cd project-2027
cp .env.example .env.local     # preencha DATABASE_URL e APP_SECRET
npm install
npm run db:migrate             # cria as tabelas e carrega exercícios e receitas
npm run dev                    # http://localhost:3000
```

O service worker (modo offline e notificações) só roda na versão de produção: `npm run build && npm start`.

| Comando | O que faz |
|---|---|
| `npm run lint` | ESLint |
| `npm run typecheck` | Tipos do TypeScript (inclui as rotas do Next.js) |
| `npm test` | Testes unitários (Vitest): datas, recorrência, refeições, alergias, receitas, notas de saltos, prontidão, lembretes, segurança |
| `npm run test:e2e` | Build de produção + testes ponta a ponta no navegador (Playwright, perfil Android) |
| `npm run check` | lint + tipos + unitários + build |
| `npm run db:generate` | Gera uma migration depois de mudar `src/lib/db/schema.ts` |

**Testes ponta a ponta:** precisam de um PostgreSQL local e do navegador do Playwright (`npx playwright install chromium` na primeira vez). Usam o banco de `E2E_DATABASE_URL` (padrão `postgresql://p27:p27@localhost:5432/project2027_test`), que é **apagado e recriado** a cada execução; por segurança, o nome precisa terminar em `_test`. Eles percorrem cadastro e onboarding, agenda, treino, geladeira, receitas e alergias, lista de compras, recuperação, evolução, assistente com confirmação, link do instrutor, segurança das rotas, cron, PWA e exportação. Qualquer erro de JavaScript na página reprova o teste.

### Estrutura

```
project-2027/
├── src/app/(auth)/          entrar e cadastro
├── src/app/onboarding/      configuração inicial
├── src/app/(app)/           hoje, agenda, treino, nutricao, assistente, evolucao, recuperacao, ajustes
├── src/app/instrutor/       página do link do instrutor (sem login)
├── src/app/api/             assistente, cron, push, google, export, health
├── src/lib/                 regras do app (datas, refeições, nutrição, saltos, prontidão,
│                            lembretes), banco (Drizzle), IA, autenticação e segurança
├── drizzle/                 migrations SQL
├── public/sw.js             service worker: tela offline e notificações
├── scripts/                 migrate, vapid, ícones
└── tests/                   unit/ (Vitest) e e2e/ (Playwright)
```

Tecnologias: Next.js 16 (App Router, Server Actions), React 19, TypeScript, Tailwind CSS 4, Framer Motion, Recharts, Drizzle ORM com Neon PostgreSQL, SDK oficial da Anthropic e Web Push.

## Segurança e privacidade

- Senhas com scrypt; sessões guardadas no banco, com cookie `httpOnly`, `secure` e `SameSite=Lax`; limite de tentativas de login e de cadastro.
- Em **Ajustes → Segurança**: troca de senha e lista de aparelhos conectados, com opção de desconectar cada um.
- Todo dado enviado é validado no servidor e sempre filtrado pelo usuário logado.
- Tokens do Google cifrados com AES-256-GCM; o link do instrutor é aleatório, guardado só como hash, com validade e revogação.
- Cabeçalhos de segurança: Content-Security-Policy com nonce, HSTS, `X-Frame-Options: DENY`, `Referrer-Policy`.
- **Ajustes → Seus dados:** exportação completa em JSON e exclusão definitiva da conta.
- Segredos só em variáveis de ambiente; `.env*` fica fora do Git.

## Problemas comuns

| Sintoma | O que fazer |
|---|---|
| Erro ao abrir o app logo após o deploy | Confira `DATABASE_URL` e `APP_SECRET` (32+ caracteres) em *Production* e faça Redeploy. `GET /api/health` responde `{"ok":true,"database":"ok"}` quando o banco está acessível. |
| "Notificações não configuradas no servidor" | Faltam `VAPID_PUBLIC_KEY` e `VAPID_PRIVATE_KEY` (ou o Redeploy depois de criá-las). |
| "Notificações bloqueadas neste navegador" | Libere em Configurações do Android → Apps → Chrome (ou PROJECT 2027) → Notificações, ou no cadeado ao lado do endereço. |
| Lembretes não chegam | Veja o histórico do cronjob no cron-job.org: `401` = `CRON_SECRET` diferente; `503` = `CRON_SECRET` não definido na Vercel. Confira também se o lembrete está ligado em **Ajustes → Notificações**. |
| Google: `redirect_uri_mismatch` | O URI no Google Cloud precisa ser exatamente `APP_URL` + `/api/google/callback` (mesmo domínio, `https`, sem barra extra). |
| Google desconecta toda semana | O app do Google Cloud está em modo *Teste*: mude para **Em produção** (veja [Google Agenda](#google-agenda)). |
| Assistente em "modo básico" | Falta a chave de IA (ou a IA foi desligada em **Ajustes → Assistente**). Use **Testar conexão** para ver o erro do provedor. |
| No iPhone não aparece a opção de notificações | Instale pela Tela de Início e abra o app por lá (iOS 16.4+). |
