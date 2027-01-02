# NEXVITA

*Anteriormente PROJECT 2027.* A pasta, o endereço publicado e os nomes internos (cookies, banco local, formato das cópias) continuam com o nome antigo de propósito: trocá-los sairia caro para quem já usa. Veja [docs/marca-nexvita.md](docs/marca-nexvita.md).

Plataforma pública de saúde, alimentação, atividade física e hábitos saudáveis. Qualquer pessoa a partir de 13 anos cria a própria conta (de 13 a 17, com a ciência do responsável legal) e recebe uma configuração inicial conforme objetivos, idade, rotina, local de treino e preferências alimentares. Funciona no navegador e no celular como app instalado (PWA), com os dados na nuvem.

Versão atual: **1.3** ([o que mudou](docs/versao-1.3.md)). Anteriores: [1.2](docs/versao-1.2.md), [1.1](docs/versao-1.1.md) e [1.0](docs/versao-1.0.md). Para desfazer uma publicação: [docs/reversao.md](docs/reversao.md).

> **Cuidados de saúde.** As recomendações seguem a faixa etária: para menores de 18 anos não há metas de emagrecimento, déficit calórico, jejum, dietas restritivas nem contagem de calorias, e o sono de referência é de 8 a 10 h. Para adultos, mudanças são sempre graduais. Alergias e restrições bloqueiam receitas e substituições. Os treinos priorizam técnica, descanso e progressão gradual. Nada aqui substitui médico, nutricionista ou profissional de educação física.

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
| **Início (público)** | Página de apresentação com o slogan "Sua melhor versão começa hoje.": seções que surgem ao rolar (só CSS, desligadas com "reduzir movimento"), **abas interativas com telas reais do app** (capturas com dados de exemplo, em `public/landing/`), como funciona, benefícios, segurança e privacidade, instalação no iPhone e no Android (com o botão "Instalar agora" do navegador quando disponível), perguntas frequentes e compartilhamento (WhatsApp, Telegram, X, Facebook, copiar link e a folha do sistema). SEO: título e descrição, link canônico, prévia para redes sociais (`/landing/og.png`), dados estruturados (WebApplication e FAQPage), sitemap e robots. Sem depoimentos, avaliações ou números inventados. Termos de Uso e Política de Privacidade (LGPD). |
| **Hoje** | **Pontos** no símbolo dourado (leva a Pontos e ranking), saudação com o perfil ao lado, **monitoramento diário** (água com registro em um toque e o diário alimentar) e **Minha rotina**, em ordem de horário: cada cartão abre os detalhes e as ações (iniciar o treino, registrar a refeição, concluir a tarefa, abrir o compromisso). À vista ficam os compromissos do dia e a próxima refeição; "Ver o dia inteiro" mostra tudo, do acordar ao dormir. Embaixo, o que não tem hora marcada (sono, hábitos, tarefas), as ações rápidas e o acompanhamento: progresso, marco pessoal opcional, conquistas e resumo da semana. **Personalizável** ("Personalizar o painel": mostrar, esconder e mudar a ordem, salvo na conta). O que está escondido não carrega dados. |
| **Agenda** | Calendário, compromissos (com repetição e lembrete), tarefas (prioridade, categoria, repetição), rotina com horários de refeições, academia e sono, e hábitos. Google Agenda opcional. |
| **Treino** | **A ficha do seu instrutor no centro.** Cadastre exatamente o treino que recebeu da academia ou do personal: fichas A, B, C, D, E... com nome, dias da semana e horário próprios; cada exercício com o **nome como está na ficha** (com sugestões da biblioteca), **séries uma a uma** (repetições e carga em kg de cada série, ex.: 12/10/8 com 20/22,5/25 kg), descanso, ordem e **observações do instrutor**; adicionar, editar, excluir, **duplicar** e reorganizar exercícios. Quando o nome corresponde a um exercício da biblioteca, a **demonstração** aparece sem trocar o nome da ficha. **Importar ficha** (Treino › Fichas › Importar): texto colado de outro app, **foto ou captura de tela lida no próprio aparelho** (OCR gratuito com Tesseract, servido pelo app em `/ocr`, a imagem não sai do celular), **PDF** com texto ou **digitalizado** (também lido no próprio aparelho, sem enviar o arquivo) ou do zero; a leitura mostra **o que está sem dúvida e o que falta conferir**, com o trecho original ao lado, e aponta **exercícios repetidos**; com IA configurada e permitida (maiores de 18, consentimento em Ajustes › Assistente), leitura opcional por IA. **Nada é salvo antes da revisão**, em que tudo pode ser corrigido. **Treino ao vivo**: exercício atual ("Agora") e o próximo em destaque, coluna **Ficha** com a carga e as repetições planejadas de cada série ao lado da carga e das repetições feitas, concluir série, descanso automático mostrando o próximo passo, progresso, última execução; mudar a carga no treino **não altera a ficha**, a não ser que você marque "Atualizar a ficha com as cargas de hoje" ao concluir. Cronômetro com **pausar e retomar**, detecção de **treino esquecido**, sem sessões duplicadas, **resumo ao concluir**, tela sempre ligada, **sugestão conservadora de progressão** (só sugestão), troca de exercício no meio do treino e **recordes pessoais**. **Lembretes por ficha**: os dias de academia seguem as fichas e o horário de cada ficha; tocar na notificação abre direto o treino do dia. **Treinos prontos** (academia, casa, aeróbico, alongamento) continuam disponíveis só como opção: o app não gera nem substitui a ficha do instrutor, e o cadastro inicial não cria fichas a menos que a pessoa escolha. Biblioteca com filtros, execução, cuidados, alternativas e **demonstrações animadas originais** em 25 exercícios. Histórico, evolução por exercício, frequência semanal, dias de descanso e recomendações de recuperação. Um profissional também pode editar as fichas por um link seguro, com os mesmos recursos. |
| **Alimentação** | Planejamento automático da semana (só preenche horários vazios, varia as receitas — sem repetir prato nem a mesma família em dias seguidos — e respeita alergias, padrão alimentar e preferências), **troca de uma refeição** por alternativas que não repetem a semana, **biblioteca de 202 receitas** com ingredientes acessíveis no Brasil, filtros por **tempo de preparo, custo estimado (faixas), ingredientes (com/sem) e preferências**, **alimentos que você não gosta** (ficam fora das sugestões e do plano), sugestões conforme objetivos e horários, registro de refeições, geladeira e armário, "com o que tenho", biblioteca de receitas saudáveis com substituições seguras e filtros (acessíveis, vegetarianas, veganas, rápidas), lista de compras automática (compartilhável pela folha do celular, copiando ou direto no **WhatsApp**) e receitas novas com IA (opcional). **Planejamento do mês** (Alimentação › Mês): calendário com as refeições de cada dia e "Planejar as próximas 4 semanas", que só preenche horários vazios com as mesmas regras de variedade e segurança. **Porções automáticas**: de 1 a 12 porções, com as quantidades ajustadas (frações caseiras, singular e plural, gramas e mililitros arredondados, kg/L acima de 1.000; "a gosto" e "1 pitada" ficam como estão). **Modo de preparo** (`/nutricao/receitas/<id>/cozinhar`): um passo por vez em letras grandes, tela sempre ligada, ingredientes marcáveis já nas porções escolhidas, **cronômetros de cozinha** (sugeridos pelos tempos citados em cada passo, vários ao mesmo tempo, pausar, +1 min, alarme com som e vibração, e que continuam contando se a pessoa sair e voltar), substituições seguras e "Registrar que comi" no fim (a mesma checagem de alergias do planejamento). **Histórico de refeições** (Alimentação › Histórico): 7, 30 ou 90 dias, refeições feitas e puladas, pratos diferentes e os mais comidos. **Diário alimentar** com os 597 alimentos da tabela brasileira TACO e medidas caseiras do IBGE, **leitor de código de barras** (Open Food Facts), registro manual e **estimativa por foto** (só com IA configurada), resumo aproximado do dia e histórico — sem calorias para menores de 18 anos. |
| **Hidratação** | Registro em um toque com os seus recipientes (copo, garrafa…), por voz quando o navegador permite, desfazer, copo que enche, média da semana, sequência de dias na meta e meta ajustável dentro de uma faixa segura para a idade; lembretes só quando você está abaixo do esperado para o horário. |
| **Assistente** | Responde "O que posso comer agora?", "O que posso preparar com o que tenho?", "Qual é meu treino de hoje?", "Quais são meus compromissos?", "Como posso organizar meu dia?", "Como foi minha evolução nesta semana?", consulta o **histórico de treinos** ("Evoluí no supino?", "Onde eu mais evoluí?", "Resumo dos últimos 3 meses"), explica exercícios com os textos da biblioteca ("Como faço prancha?") e analisa o diário alimentar (sem calorias para menores de 18 anos). Cria tarefas, compromissos, refeições planejadas, itens da lista de compras e da geladeira, dias de descanso, **fichas de treino** (plano pronto ou ficha só com exercícios da biblioteca), muda **dias e horário dos treinos** e **lembretes**, e guarda **preferências na memória** — tudo **somente depois que você confirma**. A memória (até 30 frases curtas) é individual e pode ser vista, apagada e exportada em **Ajustes → Assistente**. **Ditado por voz** quando o navegador oferece reconhecimento de fala. Sem chave de IA, funciona em modo básico com os seus dados e entende esses mesmos pedidos em frases simples. |
| **Convites** | **Convidar amigos** (menu "Mais" e barra lateral): link (`/convite/CODIGO`) e código próprios de 8 caracteres, botão de WhatsApp com a mensagem pronta, Telegram, copiar link ou código e a folha de compartilhamento do celular. Quem abre o link vê um aviso na página inicial e o código já vem preenchido no cadastro (também dá para digitar). O convite **vale** quando a pessoa conclui a configuração inicial e usa o app em 2 dias diferentes nas primeiras 2 semanas. **Antifraude**: não valem variações do e-mail de quem convidou (pontos e +etiqueta do Gmail), contas de teste, mais de 3 cadastros da mesma rede em 30 dias (só um código irreversível do IP é guardado) nem mais de 5 por dia no mesmo convite; abrir o próprio link logado não marca nada; conta excluída deixa de contar. Conquistas de 1, 3 e 10 convites (sem XP). Quem convidou vê só números, nunca nomes ou dados. |
| **Evolução** | Constância semana a semana (treinos, hábitos, hidratação e sono), metas, recordes pessoais, força estimada dos treinos, diário e **relatórios da semana, do mês, de 3 meses e do ano**, com gráficos de cargas, repetições, frequência e desempenho: frequência de treinos (e treinos por semana no mês), hábitos, hidratação, sono, **evolução de cada exercício** (maior carga e força estimada contra o período anterior), **conquistas do período** (dias ativos, recordes e convites validados), resumo da rotina, **sugestões** práticas (sem dieta, peso ou cobrança), **PDF** gerado na hora no servidor (`/api/relatorios/pdf`, não fica guardado) e **compartilhamento opcional** só com treinos, recordes e dias ativos. **Pontos e ranking**: até 100 pontos por dia, calculados no servidor por organização e constância (descansar vale o mesmo que treinar; peso, cargas e calorias não contam), com ranking opcional, só para adultos e com apelido sorteado ([regras](docs/pontuacao-e-ranking.md)). **Conquistas**: nível, sequência de constância, 3 missões por dia conforme o plano (treino, descanso ou dia livre), 3 desafios por semana que revezam, calendário de 12 semanas e medalhas — nada premia peso, dieta, calorias ou treinar todos os dias. Compartilhamento opcional, só com o texto mostrado. |
| **Recuperação** | Sono com referência por idade, check-in de prontidão (energia, dor muscular, humor, estresse), hidratação, dias de descanso e rotinas de alongamento e mobilidade guiadas. |
| **Lembretes** | Água, refeições, treino, movimento nos dias sem treino, alongamento, hábitos pendentes, check-in, compromissos, tarefas, hora de dormir, recuperação depois de um treino muito intenso e revisão da semana (domingo, 18h) — cada um ligável e com horário próprio. **Horário silencioso** (compromissos e tarefas com horário continuam avisando), **limite de lembretes por dia** (os mais importantes primeiro) e **"Adiar 30 min"** direto na notificação (Android e computador; o iPhone ainda não mostra botões em notificações de apps da web). **Lembretes de hoje** (Ajustes → Notificações): veja o que vai chegar e adie (+30 min, +1 h, +2 h) ou pule um lembrete só hoje. **Resumo do dia personalizável**: horário próprio e o que entra (treino ou descanso, compromissos, tarefas, refeições planejadas, meta de água, hábitos, hora de dormir). Ajustes organizados **por categoria** (Resumos, Treino e movimento, Alimentação, Hidratação, Sono e recuperação, Hábitos, Agenda, Convites e comunicados). |
| **Central de notificações** | Histórico de até **90 dias** de tudo o que o app avisou (lembretes, comunicados da equipe, convites validados e o teste de notificação), com **lidas e não lidas**, filtros por categoria, "marcar todas como lidas" e o **número de não lidas** em "Mais" e no menu lateral (um ponto verde em "Mais" avisa que há novas). Cada aviso tem **link direto**: tocar na notificação do celular ou na central abre a tela certa e marca como lido (`/notificacoes/abrir/<id>`, só para a própria conta). **Controle de duplicidade**: cada lembrete sai uma única vez (chave por conta) e um aviso repetido, como o da água, substitui o anterior ainda não lido. O envio ao celular e o service worker continuam os mesmos. |
| **Ajuda e suporte** | **Central de ajuda** (menu "Mais" › Ajuda): 23 artigos passo a passo com botão para a tela certa, busca sem acentos, perguntas frequentes e o **tutorial interativo "Primeiros passos"** (7 passos marcados sozinhos pelo que a pessoa fez de verdade: notificações, ficha, treino, água, refeição, check-in e painel). **Falar com a equipe**: dúvida, problema, sugestão ou elogio, com área do app e, só com permissão, o tipo de aparelho e navegador (ex.: "iPhone (iOS 17.4) · Safari") e a versão publicada; **acompanhamento** em Ajuda › Minhas solicitações (aguardando a equipe, respondida, resolvida), conversa na própria solicitação e aviso de resposta na central de notificações (sem o texto da resposta no celular). Até 5 solicitações por dia. **Avaliação voluntária** de 1 a 5 com comentário opcional, que pode ser mudada. No painel: **/admin/suporte** com a fila (quem aguarda a equipe primeiro), filtros, resposta, status, mediana do tempo da 1ª resposta e o resumo das avaliações (sem nomes e sem contas de teste); cada resposta entra na auditoria. |
| **Aparência** | Fundo branco, detalhes em azul e verde e Times New Roman (a do aparelho; onde ela não existe, a Tinos, de mesmas medidas e licença livre, servida pelo próprio app). Tema **claro** (padrão), **escuro** ou **automático** (segue o aparelho), escolhido em **Ajustes → Aparência** e guardado num cookie de preferência. Cores com contraste AA nos dois temas, verificadas por testes automáticos de acessibilidade (axe) em todas as telas. |
| **Sem internet** | Aviso quando a conexão cai; o que você registrar na tela aberta (como as séries do treino) é reenviado sozinho quando a internet volta; a água registrada offline fica guardada no aparelho mesmo se o app for fechado, já aparece no total e sincroniza ao reconectar, sem duplicar. Telas ainda não abertas mostram uma página offline. Gráficos e animações que não puderam ser baixados aparecem sozinhos quando a conexão volta, sem derrubar a tela. |
| **Ajustes** | Perfil, aparência, objetivos, rotina, alimentação e alergias, notificações, marco pessoal, Google Agenda, integrações (e o que exige app nativo), link do profissional, assistente e memória, senha e aparelhos conectados, exportação e exclusão dos dados. Para menores de 18 anos, a seção **Família** mostra quem acompanha a conta, as permissões aplicadas, o tempo de uso de hoje e o histórico da supervisão. |
| **Painel da família** (`/familia`) | **Conta própria para pais e responsáveis**, criada a partir do link enviado ao e-mail informado no cadastro do adolescente (depois de autorizar, ou por convite em Ajustes › Família); só para maiores de 18 anos, até 2 responsáveis por conta (o segundo é convidado pelo primeiro, no painel). O responsável **libera ou desliga** o compartilhamento com profissionais, o Google Agenda e testes/cupons (tudo começa desligado para menores e desligar vale na hora: links revogados e Google desconectado), **revoga** links de profissionais um a um ou todos, vê o **tempo total de uso por dia** (7 dias) e define um **aviso de tempo** (não bloqueia), acompanha o **histórico** e pode **pedir a exclusão** da conta e dos dados (acontece em 7 dias, com aviso ao adolescente para baixar os dados; dá para cancelar) ou **deixar de acompanhar**. **Não mostra** conversas, diário, refeições, treinos, sono, peso, anotações nem lembretes. O adolescente é avisado de cada mudança e vê o aviso "Supervisão da família ativa". A supervisão termina sozinha aos 18 anos. Isolamento entre famílias testado. Detalhes e o mapeamento para a LGPD e o ECA Digital em [`docs/supervisao-parental.md`](docs/supervisao-parental.md). |

## Publicar na Vercel com Neon

Você precisa de: conta no GitHub (o código já está no repositório), conta na [Vercel](https://vercel.com) e conta na [Neon](https://neon.tech). Os planos gratuitos bastam.

### 1. Banco de dados (Neon)

Escolha **um** dos caminhos:

- **Pela Vercel (mais simples; é como a produção está configurada):** depois de criar o projeto (passo 2), abra **Storage → Create Database → Neon**, plano **Free**, região **São Paulo (gru1)** e **desligue "Managed Better Auth"** (ele faz consultas periódicas que impedem o banco de "dormir" e gastam a cota gratuita). Conecte ao projeto marcando **só o ambiente *Production*** (assim deploys de prévia não mexem no banco real). A Vercel cria `DATABASE_URL` (com pool de conexões) e `DATABASE_URL_UNPOOLED` (conexão direta, usada nas migrations).
- **Direto na Neon:** crie um projeto (região mais próxima, por exemplo São Paulo), clique em **Connect** e copie a *connection string* (`postgresql://...neon.tech/neondb?sslmode=require...`). Ela será a `DATABASE_URL`.

As tabelas são criadas automaticamente a cada deploy: o `vercel.json` manda a Vercel rodar `npm run vercel-build`, que aplica as migrations antes do build. Para menos latência, use nas funções da Vercel a mesma região do banco (**Settings → Functions → Function Region**; em produção: `gru1`, São Paulo).

**Cota gratuita da Neon:** 100 CU-horas por projeto por mês. O banco "dorme" depois de 5 minutos sem uso e acorda sozinho no próximo acesso (meio segundo a alguns segundos). Com compute fixo em 0,25 CU, ele pode ficar acordado até ~400 h por mês. O agendador de lembretes a cada 15 minutos usa cerca de 60 CU-horas (o banco fica acordado ~5 min a cada execução); o uso do app soma o resto. Agendar a cada 5 minutos manteria o banco acordado 24 h por dia (~180 CU-horas) e ele seria suspenso até o mês seguinte. Consumo do mês: Neon Console → projeto → **Monitoring/Usage**.

### 2. Projeto na Vercel

1. **Add New… → Project** e importe o repositório do GitHub.
2. Em **Root Directory**, escolha **`project-2027`** (importante: o repositório tem outros projetos na raiz).
3. Framework: **Next.js** (detectado sozinho). Não altere os comandos de build.
4. Em **Environment Variables**, adicione antes do primeiro deploy:

   | Variável | Valor |
   |---|---|
   | `DATABASE_URL` | a connection string da Neon (se não usou a integração do passo 1) |
   | `APP_SECRET` | um segredo com 32+ caracteres: rode `npm run secret` ou `openssl rand -base64 32` |
   | `PRIVACY_CONTACT` | contato do encarregado de dados, exibido na Política de Privacidade (recomendado) |

5. **Deploy.** O app sai da branch de produção do projeto (normalmente a `main`).
6. **Plano gratuito (Hobby):** os [termos da Vercel](https://vercel.com/legal/terms) só permitem uso pessoal ou não comercial. Antes de cobrar por qualquer coisa, troque de plano.
7. **Privacidade na hospedagem:** em **Team Settings → Data Preferences**, escolha **Opt-Out**. No plano gratuito, o padrão é permitir que a Vercel use código e estatísticas para treinar IA ([explicação dela](https://vercel.com/changelog/updates-to-terms-of-service-march-2026)).

### 3. Primeiro acesso

1. Abra o endereço do projeto (em produção: `https://project-2027-app.vercel.app`): aparece a página de apresentação. Toque em **Criar conta**.
2. A configuração inicial pergunta objetivos, idade, nível, local e dias de treino, rotina, alimentação e alergias, e já cria um plano de treino adequado e hábitos iniciais.
3. O cadastro é aberto ao público, com proteções contra abuso (veja [Cadastro, acesso por código e proteção contra abuso](#cadastro-acesso-por-código-e-proteção-contra-abuso)).

### 4. Instalar no celular

**iPhone (iOS 16.4 ou mais novo):**
1. Abra o endereço do app no **Safari** (outros navegadores do iPhone também têm a opção, mas o Safari é o caminho mais garantido).
2. Toque em **Compartilhar** (quadrado com seta) → **Adicionar à Tela de Início** → **Adicionar**.
3. Abra o NEXVITA **pelo ícone da Tela de Início** (é ele que pode receber notificações) e entre na sua conta.
4. **Ajustes → Notificações → Ativar notificações neste aparelho** → **Permitir** → **Enviar teste**.

**Android:** no Chrome, menu **⋮ → Instalar app** (ou **Adicionar à tela inicial**).

Instalado, ele abre em tela cheia, com atalhos para Hoje, Treino, Assistente e Alimentação (no Android, segurando o ícone), e mostra uma tela própria quando estiver sem internet. O ícone (coração azul com o pulso verde) é gerado por `npm run icons` a partir de `src/lib/brand.ts`.

> **Mudou alguma variável na Vercel?** Ela só vale depois de um novo deploy: **Deployments → ⋯ → Redeploy**.

## Integrações opcionais

Tudo abaixo é opcional. Sem a configuração, o app continua funcionando e mostra em **Ajustes** o que falta, sem botões de enfeite.

### Assistente com IA

O assistente, as receitas, a foto de refeição e a leitura de ficha em imagem usam o provedor de IA configurado. A produção usa a **Cloudflare Workers AI** (cota gratuita), liberada pela administração em 18/12/2026 só para maiores de 18 anos que ativarem e consentirem (dá para desligar em Administração → Sistema).

**Cloudflare Workers AI (cota gratuita de 10.000 neurônios por dia):**
1. Na Cloudflare, crie um token de API com a permissão **Workers AI → Read** (e nada mais) e anote o ID da conta (32 caracteres).
2. Na Vercel (Production), crie `CLOUDFLARE_API_TOKEN` (marque como *Sensitive*) e `CLOUDFLARE_ACCOUNT_ID`, e faça o redeploy. Modelo padrão: `@cf/google/gemma-4-26b-a4b-it` (troque com `CLOUDFLARE_AI_MODEL`; modelos que exigem plano pago são recusados).
3. Tetos diários (dia UTC, como a cota da Cloudflare): `AI_DAILY_NEURONS` para o app (padrão 7.500, nunca acima de 9.500) e `AI_DAILY_NEURONS_PER_USER` por pessoa (padrão 750). Cada pedido reserva o custo estimado antes de sair e é acertado com os tokens informados pela Cloudflare; ao atingir um teto, o modo básico responde, com aviso.
4. Em **/admin/sistema → IA externa**: verificar conexão (sem custo), teste rápido e teste completo com dados fictícios (pessoa e imagens geradas para o teste), consumo do dia e dos últimos 14 dias.
5. **Liberação para o público:** só pelo cartão **IA externa**, confirmando os requisitos (termos vigentes da Cloudflare para um app usado também por adolescentes, licença do Gemma 4, Política de Privacidade e aviso de consentimento, diagnóstico completo aprovado). Até lá, todos usam o modo básico. Depois de liberada, cada pessoa maior de 18 anos ainda precisa ativar e consentir em **Ajustes → Assistente**; menores de 18 anos usam sempre o modo básico.

Proteções: o token e a conta ficam só no servidor (nunca no navegador nem nas respostas do diagnóstico); nome, e-mail e data de nascimento não são enviados; telefones, e-mails, documentos, cartões e CEP escritos no chat viram marcadores antes do envio (e voltam só dentro do app); fotos vão sem metadados (EXIF/GPS); pedidos de risco (crise, compensações, dietas extremas, substâncias e, para menores, qualquer meta de peso) recebem uma resposta fixa e segura, sem IA. Segundo a Cloudflare, as inferências comuns não ficam guardadas e não são usadas para treinar modelos.

Licença do modelo e revisão dos termos: [docs/ia-licenca-e-termos.md](docs/ia-licenca-e-termos.md) (Gemma 4 sob Apache 2.0). Alternativa local para menores: [docs/avaliacao-ia-local-menores.md](docs/avaliacao-ia-local-menores.md).

Outros provedores continuam possíveis:

**Google Gemini (gratuito, com limites diários):**
1. Em [Google AI Studio → API keys](https://aistudio.google.com/apikey), com uma conta Google de adulto, crie uma chave. Não ative faturamento no projeto (assim fica na camada gratuita).
2. Na Vercel (Production), crie:

   | Variável | Valor |
   |---|---|
   | `AI_PROVIDER` | `openai` (o Gemini é usado pelo endpoint compatível com OpenAI) |
   | `AI_BASE_URL` | `https://generativelanguage.googleapis.com/v1beta/openai` |
   | `AI_MODEL` | `gemini-3.5-flash` |
   | `AI_FALLBACK_MODEL` | `gemini-3.5-flash-lite` (usado quando o principal está sobrecarregado ou no limite) |
   | `AI_REASONING_EFFORT` | `low` (respostas mais rápidas e econômicas) |
   | `AI_API_KEY` | a chave (marque como *Sensitive*) |

3. Redeploy e, no app, **Ajustes → Assistente → Testar conexão**.

Na camada gratuita, o Google pode usar as conversas para melhorar os produtos dele (inclusive com revisão humana). Por isso o assistente com IA externa só fica disponível para maiores de 18 anos que consentirem em **Ajustes → Assistente**; o app envia a pergunta, a faixa etária e os dados que o assistente consultar, nunca nome, e-mail, data de nascimento ou senha. Para uso público em escala, prefira um plano pago do provedor (e defina `AI_PAID_TIER=true`, que ajusta o aviso de privacidade).

**Anthropic (Claude, pago por uso):** crie uma chave no [Claude Console](https://console.anthropic.com) (com créditos em **Billing**), defina `ANTHROPIC_API_KEY` e remova `AI_PROVIDER`/`AI_BASE_URL`. Opcionais: `AI_MODEL` (padrão `claude-opus-5-5`; `claude-haiku-5-5` custa bem menos) e `AI_EFFORT` (`low` por padrão).

**Outro provedor compatível com a API da OpenAI:** `AI_PROVIDER=openai`, `AI_API_KEY`, `AI_MODEL` (obrigatório) e `AI_BASE_URL` (o endereço `/v1` do provedor).

Dá para desligar a IA em **Ajustes → Assistente**: ele volta ao modo básico, sem enviar nada para fora.

### Notificações push

1. Em um computador com Node.js 20+ (ou no GitHub Codespaces), dentro de `project-2027`: `npm install` e depois `npm run vapid`.
2. Copie as duas linhas para a Vercel: `VAPID_PUBLIC_KEY` e `VAPID_PRIVATE_KEY`. Opcional: `VAPID_SUBJECT` (`mailto:seu-email` ou o endereço do app). Faça Redeploy.
3. No celular, com o app instalado: **Ajustes → Notificações → Ativar notificações neste aparelho**, permita e toque em **Enviar teste**.

Gere as chaves uma vez só. Se precisar trocá-las, cada aparelho que já tinha ativado se reinscreve sozinho na próxima vez que o app for aberto (o app também confere a inscrição uma vez por dia, para os lembretes voltarem caso o serviço de push a tenha descartado).

### Lembretes no horário (agendador)

As notificações de refeições, treino, movimento, alongamento, hábitos, compromissos, tarefas, água e sono saem quando um agendador chama o app **a cada 15 minutos**, 24 h por dia: cada lembrete sai na execução mais próxima do horário (no máximo ~8 minutos antes ou ~7 depois; os textos usam horário absoluto, como "Começa às 16:00"). O plano gratuito da Vercel só permite agendamentos diários, por isso é usado um serviço externo gratuito. Não use intervalo menor: veja a cota da Neon no passo 1.

1. Gere um segredo (`npm run secret` ou `openssl rand -hex 32`) e crie `CRON_SECRET` na Vercel. Faça Redeploy.
2. Em [cron-job.org](https://cron-job.org), crie uma conta e um **cronjob**:
   - **URL:** `https://SEU-ENDERECO/api/cron/reminders`
   - **Execution schedule:** *Custom* → minutos **7, 22, 37 e 52**, todas as horas, todos os dias (fuso America/Sao_Paulo). Evitar o minuto 0 foge do horário de pico do serviço.
   - **Advanced → Headers:** nome `Authorization`, valor `Bearer SEU_CRON_SECRET`
3. Clique em **Test run**: a resposta deve ser `200` com `{"ok":true,...}`. Com muita gente a avisar ao mesmo tempo, ela vem em até 20 segundos como `202` com `"running":true`: os envios continuam depois dela, e isso não é falha.
4. Em **Notifications**, ative o aviso de falhas: você recebe um e-mail se o app parar de responder. Em **History**, cada execução mostra o código (`200`) e a resposta: `due` é quantos lembretes estavam no horário e `sent`, quantas notificações foram entregues aos aparelhos (um lembrete já enviado não sai de novo).

**Telas e rotas internas rodam em servidores separados.** Na Vercel, cada um dorme alguns minutos depois do último uso, e quem abre o app depois disso espera ele ligar. A visita dos lembretes liga só o das rotas internas. Nenhuma tela ou rota define `maxDuration`: um limite próprio a colocaria em um servidor só dela, que liga do zero (o limite padrão da Vercel, 5 minutos, já basta).

**Opcional: servidor sempre acordado.** Um segundo cronjob gratuito, com o mesmo cabeçalho, mantém os dois acordados: URL `https://SEU-ENDERECO/api/cron/telas`, a cada 5 minutos. Ele abre só a tela de entrar e não acorda o banco, para não gastar a cota da Neon. **Não encurte o intervalo dos lembretes para isso:** eles consultam o banco, que ficaria acordado o mês inteiro.

São 8.928 visitas num mês de 31 dias. Estimativa do que elas gastam, diante dos [limites gratuitos da Vercel](https://vercel.com/docs/plans/hobby):

| Recurso | Limite por mês | Se a visita encontra os servidores acordados | Se encontra sempre dormindo |
|---|---|---|---|
| Processador (Active CPU) | 4 h | cerca de 0,1 h | cerca de 9 h |
| Memória | 360 GB-h | cerca de 4 GB-h | cerca de 30 GB-h |
| Chamadas de função | 1 milhão | até 36 mil | até 36 mil |
| Banco (Neon) | 100 CU-h | 0 | 0 |

Ligar um servidor foi contado como 1,8 s de processador, o tempo a mais da primeira resposta depois de uma pausa, e cada visita usa dois servidores. Cada 1% de visitas que os encontra dormindo soma cerca de 0,1 h por mês.

Para comparar: sem essa visita, os lembretes encontram o servidor dormindo quase sempre e gastam até cerca de 1,5 h por mês. Com ela funcionando, eles também o encontram acordado, e o total cai.

Nas medições, o servidor das telas continuava acordado 5 minutos depois do último uso e já dormia aos 7. A folga é pequena e a Vercel não garante esse tempo. Passar de um limite [pode pausar a conta](https://vercel.com/docs/limits/fair-use-guidelines), com todos os projetos dela. Por isso:

1. Olhe **Vercel → Usage → Active CPU** dos últimos 30 dias. Só ligue se estiver abaixo de 2,5 h: assim, nem o pior caso de um teste de 3 dias passa do limite.
2. Ligue por 3 dias e olhe de novo. Mantenha só se esses 3 dias somarem menos de 0,4 h (4 h divididas por 30 dias, vezes 3).
3. Passou disso? Desative o cronjob. O app continua igual; só a primeira abertura depois de um tempo parado volta a demorar mais.

Além disso, o `vercel.json` já agenda na própria Vercel a rotina diária `/api/cron/daily` (11:00 UTC, 8h em Brasília): limpeza de registros antigos e o resumo da manhã. A Vercel envia o `CRON_SECRET` sozinha nessa chamada. Em **Ajustes → Notificações** aparece quando saiu o último lembrete; você escolhe quais lembretes quer e com quanta antecedência.

### Google Agenda

O app pode mostrar os eventos do Google na agenda e enviar compromissos do app para o Google (opção em cada compromisso).

1. No [Google Cloud Console](https://console.cloud.google.com), crie um projeto (ex.: "NEXVITA").
2. **APIs e serviços → Biblioteca:** ative a **Google Calendar API**.
3. **Google Auth Platform** (tela de consentimento OAuth):
   - **Branding:** nome do app e e-mail de suporte.
   - **Público-alvo:** tipo **Externo**. Enquanto estiver em *Teste*, adicione a sua conta Google em **Usuários de teste**.
   - **Acesso a dados:** adicione o escopo `https://www.googleapis.com/auth/calendar.events.owned`.
4. **Clientes → Criar cliente → Aplicativo da Web.** Em **URIs de redirecionamento autorizados**, coloque exatamente `https://SEU-ENDERECO/api/google/callback`.
5. Na Vercel: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` e `APP_URL=https://SEU-ENDERECO` (sem barra no final). Faça Redeploy.
6. No app: **Ajustes → Integrações → Conectar Google Agenda**.

Em modo *Teste*, o Google invalida a autorização da agenda a cada 7 dias (seria preciso reconectar toda semana), e só as contas em **Usuários de teste** conseguem conectar. Para evitar, em **Público-alvo** mude o status para **Em produção** e reconecte a agenda uma vez. Sem a verificação do Google, aparece um aviso de "app não verificado" ao conectar a agenda e há um limite de 100 pessoas. O passo a passo da verificação, com os textos prontos em português e em inglês, está em [Verificação do Google](docs/verificacao-do-google.md).

Os eventos são lidos na hora e não ficam guardados. Eles aparecem no Hoje, na Agenda e nas respostas do assistente no modo básico, montadas no app. Para a IA externa, dependem de uma autorização à parte em **Ajustes → Assistente**, desligada por padrão.

Na tela do Google, a permissão da agenda pode vir com uma caixa de seleção: ela precisa ficar marcada. Se for desmarcada, o app não conecta e explica o motivo em Ajustes. Falhas depois de conectado (API desativada no projeto, permissão retirada, acesso expirado) aparecem em **Ajustes → Integrações** e na mensagem ao salvar o compromisso, que continua salvo no app.

**Conferir sem fazer login:** a rota `/api/test/google` (com o segredo `E2E_OUTBOX_SECRET` no cabeçalho `Authorization: Bearer`) mostra:
- os endereços de retorno;
- se o Google aceita o cliente e o segredo (troca um código inválido de propósito: "invalid_grant" quer dizer que cliente e segredo estão certos);
- o uso em números: contas que entram com o Google, agendas conectadas, erros e compromissos enviados.

Com `?verificar=agenda`, ela também confere as três conexões mais recentes: renova o acesso e consulta a agenda pedindo só o tipo da resposta. Assim nenhum evento é lido ou criado. Ela nunca mostra o cliente, o segredo, tokens ou e-mails. O mesmo resumo aparece em **Administração → Sistema**.

### E-mails: confirmação de conta, nova senha e autorização do responsável

Sem um serviço de e-mail, o app funciona, mas não confirma e-mails, não oferece "Esqueci minha senha" (a tela explica isso) e não pede a autorização do responsável por e-mail. Com ele, liga sozinho:

- **código de acesso** de 6 dígitos para entrar e criar conta (veja [Cadastro, acesso por código e proteção contra abuso](#cadastro-acesso-por-código-e-proteção-contra-abuso));
- **confirmação de e-mail** por link (fluxo antigo, mantido para links já enviados e para o cadastro com senha quando não há e-mail configurado);
- **"Esqueci minha senha"** com link de uso único (1 hora), que desconecta todos os aparelhos e avisa por e-mail;
- **autorização do responsável** (13 a 17 anos): o responsável recebe um link para autorizar; se recusar, a conta e os dados são excluídos; se autorizar, pode criar o acesso próprio ao **painel da família**;
- **convite para o painel da família**, enviado pelo adolescente em Ajustes › Família ao e-mail do responsável (link de 7 dias, uso único);
- limites: no máximo 3 e-mails por hora para o mesmo endereço e teto diário (`EMAIL_DAILY_LIMIT`, padrão 250). Até 60% do teto vão para endereços que ainda não têm conta; o resto fica reservado a quem já usa o app.

**Brevo (gratuito, 300 e-mails por dia, sem domínio próprio):**

1. Crie a conta em [brevo.com](https://www.brevo.com).
2. **Senders, Domains & Dedicated IPs → Senders → Add a sender:** use o e-mail que vai aparecer como remetente e confirme o código que chega nele.
3. **SMTP & API → API Keys → Generate a new API key.**
4. Na Vercel: `BREVO_API_KEY` = a chave (começa com `xkeysib-`; a chave SMTP `xsmtpsib-` não serve) e `EMAIL_FROM` = `NEXVITA <o-email-verificado>`, sem aspas. Publique de novo **em produção** (um "Redeploy" de uma prévia não leva as variáveis para o endereço principal).
5. **Security → Authorised IPs:** desative o bloqueio de IPs não reconhecidos. Os servidores da Vercel mudam de IP a cada execução; com o bloqueio ativo, a Brevo recusa envios com "unrecognised IP address".

**Conferir e acompanhar:** em **Administração → Sistema → E-mails** há "Testar conexão com a Brevo" (chave, bloqueio de IP, plano e remetente, sem enviar nada), "Enviar e-mail de teste para mim" e os últimos envios com o motivo de cada falha e a entrega na caixa do destinatário (consultada na Brevo a cada 15 minutos, por até 3 dias). Falhas passageiras (rede, erro 5xx, excesso de pedidos) têm uma nova tentativa automática; se o e-mail não sai, o link anterior continua valendo e a tela de cadastro avisa a pessoa. Com 5 falhas ou devoluções em 24 h, abre um incidente para os administradores.

O app aceita o nome `EMAIL_FORM` (letras trocadas) como se fosse `EMAIL_FROM` e avisa no painel: variáveis "sensíveis" da Vercel não podem ser renomeadas, só recriadas.

**Como a Brevo entrega (conferido com e-mails reais em dezembro de 2026):**

- Remetente de provedor gratuito (Gmail, Yahoo...): a Brevo mostra o nome configurado ("NEXVITA"), mas troca o endereço por um do domínio dela (`...@NNNNNNNN.brevosend.com`) e põe o e-mail original como "Responder para". É o que mantém a autenticação (DKIM/DMARC) válida. Para exibir um endereço próprio, é preciso um domínio próprio autenticado na Brevo.
- Links e abertura: no plano gratuito, a Brevo reescreve os links clicáveis para um domínio de rastreio (`*.sendibt3.com`), que redireciona ao app, e acrescenta o pixel de abertura. Pela documentação, o pixel só pode ser removido no plano Enterprise e o rastreio de cliques não muda. Por isso cada e-mail também traz o endereço do link escrito por extenso, como texto, e esse endereço leva direto ao app.
- Corpo: a Brevo usa um único tipo de corpo por envio, então o app envia só o HTML.
- Repetição segura: cada envio leva uma chave de idempotência (`idempotencyKey`, válida por 30 minutos). Se a resposta da Brevo se perde e o app tenta de novo, o e-mail não sai em dobro.
- Entrega: o app consulta os eventos de cada e-mail (entregue, adiado, devolvido, bloqueado, spam) a cada 15 minutos, no máximo 4 consultas por rodada (o limite da Brevo é 5 por minuto).

**Resend** também funciona (`RESEND_API_KEY`), mas só envia para qualquer pessoa depois de verificar um domínio próprio.

Os links e o teto diário ficam no banco (tabelas `email_tokens` e `email_log`, com o destinatário guardado só como HMAC). Nenhum dado de saúde vai por e-mail.

### Login com Google (e por que não há login com Apple)

Usa o mesmo cliente OAuth do Google Agenda. No Google Cloud Console, no cliente "Aplicativo da Web", acrescente o URI de redirecionamento `https://SEU-ENDERECO/api/auth/google/callback` (além de `/api/google/callback`, do Agenda). Com `GOOGLE_CLIENT_ID` e `GOOGLE_CLIENT_SECRET` na Vercel, os botões "Continuar com Google" aparecem nas telas de entrada e cadastro. Antes disso, eles não aparecem. O login pede só `openid email profile` (escopos não sensíveis): não exige a verificação do Google.

- Conta nova pelo Google: a pessoa informa data de nascimento e os aceites antes de a conta ser criada (as mesmas regras de idade do cadastro).
- E-mail já cadastrado: o Google confirma o dono e o login é vinculado à conta existente.
- Em **Ajustes → Segurança**, dá para vincular ou desvincular o Google e criar uma senha própria.

**Login com Apple não está disponível:** o "Sign in with Apple" na web exige uma conta paga do Apple Developer Program (US$ 99 por ano), o que foge da regra de usar só serviços gratuitos.

### Painel administrativo (`/admin`)

Área exclusiva para quem administra o app, com permissão conferida no servidor a cada página e ação (quem não é administrador recebe "página não encontrada"). Ninguém consegue se dar o papel de administrador.

**Ativar o primeiro administrador (uma vez só):**

1. Entre no app com a sua conta.
2. Na Vercel, abra **Settings → Environment Variables** e copie o valor de `ADMIN_SETUP_TOKEN`.
3. Acesse `https://SEU-ENDERECO/admin/ativar` e cole o token.

A ativação só funciona enquanto não existe nenhum administrador. Depois disso, outros administradores são nomeados no próprio painel (**Usuários → conta → Tornar administrador**), e tudo fica registrado em **Auditoria**. Ao nomear alguém, o painel mostra uma única vez o código de ativação que a pessoa vai precisar.

**Verificação em duas etapas (obrigatória no painel, gratuita):** a forma principal é a **passkey** (Face ID, Touch ID, digital, Samsung Pass, Windows Hello ou bloqueio de tela), sem instalar nada. O aplicativo autenticador e os códigos de recuperação são as alternativas. Passo a passo por aparelho e detalhes de segurança: [`docs/passkeys-do-painel.md`](docs/passkeys-do-painel.md).

- **Primeira configuração:** o login no app não basta. É preciso o código de ativação (entregue por quem nomeou o administrador), um código de recuperação ou o `ADMIN_SETUP_TOKEN` da Vercel.
- **Dia a dia:** toque em **Verificar identidade** a cada 12 horas e em cada aparelho novo.
- **Aparelhos:** em **Administração → Dispositivos** dá para cadastrar até 10, renomear e revogar. Mudar aparelhos, chaves e códigos pede uma verificação feita nos últimos 10 minutos.
- **Perdeu os aparelhos e os códigos?** Em `/admin/verificar`, abra "Perdi os aparelhos e os códigos" e use o `ADMIN_SETUP_TOKEN`.

O que o painel mostra (só números agregados e dados de cadastro, nunca dados de saúde, refeições, anotações ou conversas):

- **Visão geral:**
  - **página inicial e origem dos cadastros** (30 dias): visitas, cliques em "Criar conta", cadastros, conversão e uma tabela por origem (Google, Instagram, WhatsApp, indicação, campanhas `?utm_source=`...). As visitas são contagens anônimas (soma do dia por origem, sem IP e sem identificar ninguém; navegadores automatizados não contam), e a origem do cadastro é só uma categoria, guardada num cookie do próprio app até a conta ser criada;
  - contas de teste (e-mail de domínio reservado a testes, como example.com) ficam fora de todas as métricas e ocultas na lista de usuários (a busca as encontra, marcadas);
  - total de usuários e pessoas ativas agora (últimos 10 minutos);
  - DAU, semana e MAU;
  - crescimento de cadastros e retenção por semana de cadastro;
  - funcionalidades mais usadas;
  - gráficos interativos com tabela acessível.
- **Indicações:** cadastros por convite e a parte deles no total de cadastros, convites que valeram, aguardando uso e barrados (com o motivo), cadastros por convite por dia e quem mais convidou. As decisões rodam na tarefa diária e quando a pessoa abre "Convidar amigos".
- **Usuários:**
  - busca e paginação;
  - suspender ou reativar;
  - encerrar sessões;
  - mudar plano (sem cobrança);
  - conceder ou retirar o papel de administrador;
  - reenviar a confirmação de e-mail;
  - excluir a conta (digitando o e-mail).
- **Comunicados:** mensagem no topo do app para todos ou por plano, guardada na central de notificações de quem é do público, com notificação opcional no celular (no máximo uma por dia; só para quem não desligou "Comunicados da equipe" nos ajustes).
- **Suporte:** fila de solicitações (quem aguarda a equipe primeiro), resposta, status, mediana do tempo da 1ª resposta e avaliações voluntárias (sem nomes e sem contas de teste).
- **Planos e benefícios** (estrutura de monetização **sem cobrança**):
  - Free e Premium com a **matriz de recursos editável**; as funções gratuitas de hoje ficam travadas no Free (cadeado) e nada é bloqueado enquanto `PREMIUM_ENFORCED = false` (`src/lib/plans.ts`);
  - **vitrine** em Ajustes › Seu plano: os cartões Free e Premium (preço previsto e "Em breve"), só para apresentar. Mostrar ou esconder: Administração › Planos ou Sistema › Funcionalidades ("Vitrine de planos"; padrão: visível);
  - assinatura e pagamento não existem; **teste gratuito e resgate de cupons estão travados no código** (`premium_resgates` em `src/lib/flags.ts`): o servidor recusa os dois e o painel não consegue liberá-los. Destravar exige publicar outra versão;
  - **cupons** de dias de Premium (código, descrição, dias, limite de usos e validade; encerrar e reativar) podem ficar prontos; as regras de resgate (uma vez por conta, com limite de tentativas) e do **teste gratuito** (7 dias, uma vez por conta) continuam no código, para quando a ativação for liberada;
  - **benefícios da equipe** (Premium por N dias ou sem prazo, na página de cada conta, com histórico do plano);
  - prazos vencidos voltam sozinhos para o Free na tarefa diária, sem perder nada;
  - **métricas de conversão** (Premium por origem, testes, cupons, vencimentos; só contas reais).
- **Cópias:** cópia cifrada das chaves do servidor (com senha própria, abre sem internet) e do banco, para guardar fora da infraestrutura. São duas etapas: criar e guardar os dois arquivos, e conferir os dois juntos. A situação de cada arquivo, o que falta e o motivo da última recusa ficam sempre na tela; se a confirmação de identidade vencer no meio, ela é pedida ali mesmo, sem perder o que foi preenchido. As proteções continuam as mesmas: verificação de identidade, token do servidor, senha do arquivo, aviso por e-mail e registro de auditoria. Um aviso aparece quando falta uma cópia ou a última tem mais de 7 dias. Como usar numa emergência: [`docs/recuperacao-de-desastre.md`](docs/recuperacao-de-desastre.md).
- **Versões:** cada deploy na Vercel registra o commit publicado (`app_releases`, gravado pelo `scripts/migrate.ts` no build); o painel mostra a versão no ar, o histórico e um campo para as **novidades** em linguagem simples, que aparecem na central de ajuda.
- **Sistema:**
  - status dos serviços (banco, agendador, e-mail, notificações, IA, Google);
  - tamanho e tabelas do banco;
  - consumo de APIs e custos estimados frente aos limites gratuitos;
  - **cotas gratuitas:** quanto já foi de cada uma (Vercel, Neon, e-mails e IA), para onde vai no ritmo atual, em que dia acaba e quantas pessoas ativas por dia ainda cabem. Como o app mede e o que ele faz sozinho para poupar: [`docs/cotas-e-crescimento.md`](docs/cotas-e-crescimento.md);
  - **monitoramento de incidentes**: a cada visita completa dos agendadores, o app confere erros do servidor (10 ou mais por hora), atraso dos lembretes (mais de 40 min sem passar), falhas de notificação, cotas perto do fim, e-mails com erro ou barrados pelo teto, cópias de segurança atrasadas e tentativas recusadas de entrar no painel; um incidente abre sozinho, avisa os administradores pela central de notificações e pelo celular, avisa de novo se ficar grave, aparece em destaque na visão geral e fecha quando o sinal volta ao normal;
  - **freio:** com 90% do banco ocupado, ou de uma cota do mês que vai acabar antes da hora, os novos cadastros param e o limite diário de alterações por conta cai de 2.000 para 300; abaixo de 85%, tudo volta sozinho;
  - **central de notificações** (7 dias): avisos por categoria, quanto chegou ao celular e quanto foi lido (só números);
  - execuções agendadas e histórico de erros;
  - **feature flags** para ligar e desligar o assistente, as receitas com IA, os comunicados, o link do profissional, o Google Agenda e os novos cadastros, sem novo deploy.

As tarefas agendadas (`/api/cron/*`) usam uma trava no banco: duas chamadas ao mesmo tempo não rodam em dobro, e cada execução fica registrada.

### Link do profissional

### Diário alimentar, código de barras e foto (alimentação)

- **Fonte dos valores**: TACO — Tabela Brasileira de Composição de Alimentos, 4ª ed. (NEPA/UNICAMP, 2011), que autoriza a reprodução com citação da fonte; medidas caseiras da POF 2008-2009 (IBGE). O arquivo `src/lib/nutrition/taco-data.ts` é gerado por `scripts/build-taco.ts` (instruções e hashes no próprio arquivo). O que a tabela não publica aparece como "sem dado" (nunca zero) e os totais avisam quando são um mínimo.
- **Código de barras**: o servidor consulta o Open Food Facts (base aberta, licença ODbL) enviando só o número; as respostas ficam em cache (30 dias; "não encontrado", 1 dia). A câmera usa o leitor nativo do navegador (Android) ou a biblioteca ZXing (iPhone); dá para digitar o código. Pode ser desligado no painel (flag `codigo_barras`).
- **Foto**: só para maiores de 18 anos com IA ativada e consentimento, e só quando há um provedor de IA configurado (flag `foto_alimentos`). A foto é reduzida no aparelho, enviada ao provedor só para a estimativa e não é guardada; a pessoa confere os itens antes de salvar, e eles ficam marcados como estimativa. Limite de 10 fotos por dia por pessoa.
- **Menores de 18 anos**: nada de calorias, totais ou metas — o resumo mostra só a variedade de grupos de alimentos do dia.
- Os números são referências de tabela e de rótulos, não medições do prato, e não substituem nutricionista.

### Progressão, demonstrações e equipamentos (treino)

- **Sugestão de progressão** (calculada só com os seus registros, nunca com testes de carga máxima): quem completa a faixa de repetições em todas as séries recebe a sugestão de subir cerca de 2,5% (de 0,5 a 2,5 kg) e voltar ao início da faixa; dentro da faixa, a sugestão é uma repetição a mais por série; abaixo da faixa, manter a carga (e reduzir ~10% se isso se repetir); depois de uma sessão com esforço 9–10, manter. Para **65 anos ou mais**, o aumento só vem depois de duas sessões completas seguidas e é de no máximo 1 kg. Para **menores de 18 anos** (ou idade não informada), o app **não sugere aumento de carga**: orienta confirmar a técnica com o professor. Exercícios por tempo sobem 5 s (10 s a partir de 60 s); aeróbicos longos ficam de fora. Tudo em `src/lib/training/progression.ts`, com testes.
- **Demonstrações animadas**: desenho próprio do app (figura articulada em vista lateral, sem fotos ou vídeos de terceiros), feito só para os exercícios em que o desenho é fiel ao movimento; os demais mostram a execução em texto. Respeitam a opção "reduzir movimento" do aparelho e só animam quando estão visíveis.
- **Equipamentos**: em **Ajustes → Objetivos**, marque o que você tem (halteres, barra, banco, elástico…). Sem nada marcado, o app considera o local de treino (academia: equipamentos comuns; casa e ar livre: peso do corpo). Isso define as alternativas sugeridas e o filtro da biblioteca.

Em **Ajustes → Acesso do profissional**, gere um link (válido por 7, 30 ou 90 dias) e envie ao personal trainer ou professor. Sem criar conta, ele pode criar e editar fichas (exercícios, séries, repetições, cargas e descanso) e ver os treinos das últimas 6 semanas e as melhores marcas. Nada além disso fica visível. O link pode ser revogado a qualquer momento (até 5 ativos).

### Apple Saúde, Health Connect, relógios e widgets (o que exige app nativo)

Avaliação completa (Capacitor, Apple Saúde, Health Connect, Apple Watch, widgets, notificações nativas, offline e custos de publicação): [docs/avaliacao-apps-nativos.md](docs/avaliacao-apps-nativos.md). Decisão atual: manter a PWA, sem pagamentos.

O NEXVITA é um app web instalável (PWA). Estas integrações **não existem no app** — e nada é simulado:

| Integração | Situação | Por quê |
|---|---|---|
| Apple Saúde (HealthKit) | Requer app nativo para iPhone | A Apple só libera o HealthKit para apps nativos (App Store). |
| Health Connect (Android) | Requer app nativo para Android | Só apps instalados pelo Google Play, com permissão do usuário, leem o Health Connect. |
| Relógios (Apple Watch, Wear OS, Garmin…) | Requer app nativo ou parceria | Os dados chegam pelo HealthKit/Health Connect ou por APIs dos fabricantes. As notificações do app aparecem no relógio quando ele espelha as notificações do celular. |
| Widgets na tela inicial | Requer app nativo | Widgets são recursos de apps nativos. No Android, tocar e segurar o ícone do app instalado abre **atalhos** (Treino, Registrar água, Alimentação, Assistente). |

O caminho para essas integrações é um app nativo (por exemplo, com Capacitor ou React Native) reaproveitando este backend — o que exige contas de desenvolvedor da Apple (US$ 99/ano) e do Google Play (US$ 25, taxa única). A tela **Ajustes → Integrações** mostra esse mesmo status.

### Cadastro, acesso por código e proteção contra abuso

**Versão 1.0:** com o envio de e-mails ativo (Brevo), entrar e criar conta usam o mesmo caminho: o e-mail recebe um **código de 6 dígitos**. Quem já tem conta entra direto; quem é novo informa só a **data de nascimento** (peso e altura são opcionais) e os aceites. Para 13 a 17 anos, o mesmo formulário pede o e-mail e a ciência do responsável, que recebe o pedido de autorização e depois pode criar o acesso ao painel da família. Objetivos, dieta, treinos e atividades não são obrigatórios: ficam para Ajustes ou para o passo a passo opcional em `/personalizar`. O login com Google continua, e contas antigas com senha podem usar a senha em "Prefere entrar com a sua senha?".

Proteções do código:

- 6 dígitos com gerador criptográfico, válido por **10 minutos**, **uso único** e no máximo **5 tentativas** por código (a contagem é atômica no banco);
- pedir um novo código invalida o anterior; intervalo mínimo de 45 s, até 6 códigos por hora e 15 por dia para o mesmo e-mail, 20 pedidos por hora por rede;
- erros somados por e-mail (10 por hora e 25 por dia) e por rede (30 a cada 15 minutos) travam o acesso por código por um tempo;
- o banco guarda só HMACs do e-mail e do código; a resposta ao pedir o código é igual exista ou não a conta;
- cadastro: campo invisível contra robôs, token assinado na página, limite por IP de erros (10 por hora) e de contas (8 por dia), limite global por hora (`SIGNUP_HOURLY_LIMIT`, padrão 200) e bloqueio de e-mails descartáveis.

Em caso de ataque, `SIGNUP_MODE=convite` (exige `SIGNUP_CODE`) ou `SIGNUP_MODE=fechado` interrompem novos cadastros sem afetar quem já usa o app (que continua entrando pelo código).

**Capacidade de e-mails:** cada código é um e-mail. No plano gratuito da Brevo (300 por dia; o app limita a 250 com `EMAIL_DAILY_LIMIT`), o limite pode ser atingido num dia de muitos acessos. Primeiro acaba a parte dos endereços sem conta (150 de 250): os cadastros por e-mail param até o dia seguinte e quem já tem conta continua recebendo o código. Se o total acabar, a tela avisa e sugere entrar com o Google ou com a senha. Acompanhe em Administração › Sistema › E-mails.

**Contas sem os dados mínimos** (antigas ou criadas por link) passam uma vez por uma tela curta com data de nascimento, aceites e, se quiserem, peso e altura. O histórico, os planos e o início da jornada continuam os mesmos.

## Todas as variáveis

Modelo comentado: [`.env.example`](./.env.example).

| Variável | Obrigatória | Para quê |
|---|---|---|
| `DATABASE_URL` | sim | PostgreSQL (Neon na nuvem, de preferência a URL com pool; qualquer Postgres no computador). |
| `DATABASE_URL_UNPOOLED` | não | Conexão direta, usada só nas migrations (a integração Neon da Vercel cria sozinha). |
| `APP_SECRET` | sim | 32+ caracteres. Protege sessões, códigos e links, e cifra o autenticador do painel e os tokens do Google. Trocar depois encerra as sessões e obriga a refazer essas partes. |
| `DATA_ENCRYPTION_KEY` | recomendada | 32 bytes (`npm run secret`). Cifra os dados pessoais no banco e as cópias do banco. **Sem ela, esses dados ficam ilegíveis:** faça a cópia em Administração › Cópias. |
| `DATA_ENCRYPTION` | não | `ativa` grava cifrado e converte o que já existe; `desfazer` volta para texto comum; vazia, grava texto comum e lê os dois formatos. Em produção, `ativa` só publica com a cópia da chave conferida. |
| `DATA_ENCRYPTION_KEYS_OLD` | não | Outras chaves de dados, só para leitura, separadas por vírgula. Usada na [troca de chave](docs/recuperacao-de-desastre.md#trocar-a-chave-de-dados). |
| `SIGNUP_MODE` | não | `aberto` (padrão: qualquer pessoa cria conta), `convite` (exige `SIGNUP_CODE`) ou `fechado`. |
| `SIGNUP_CODE` | só com `convite` | Código exigido no cadastro quando `SIGNUP_MODE=convite`. |
| `SIGNUP_HOURLY_LIMIT` | não | Máximo de contas novas por hora em todo o app (padrão 200). |
| `DATABASE_STORAGE_MB`, `DATABASE_COMPUTE_HOURS`, `DATABASE_TRANSFER_GB` | não | Limites do plano do banco usados nos avisos e no freio (padrão: 1.024 MB, 100 CU-horas e 5 GB enviados por mês, do plano gratuito da Neon). Ajuste ao mudar de plano. |
| `HOSTING_CALLS`, `HOSTING_CPU_HOURS`, `HOSTING_MEMORY_GB_HOURS` | não | Limites da hospedagem usados nos avisos (padrão: 1.000.000 de chamadas, 4 h de processador e 360 GB-h a cada 30 dias, do plano Hobby da Vercel). Ajuste ao mudar de plano. |
| `RETENTION_HOLD_UNTIL` | não | `AAAA-MM-DD`: até esse dia, a limpeza diária não apaga registros de erros, execuções, envios de e-mail e auditoria. Para a [apuração de um incidente](docs/protecao-de-dados/plano-de-incidentes.md). |
| `PRIVACY_CONTROLLER` | recomendada | Quem é o controlador dos dados (nome ou razão social e CPF/CNPJ), exibido na Política de Privacidade. |
| `PRIVACY_CONTACT` | recomendada | Contato do encarregado de dados (e-mail ou página), exibido na Política de Privacidade. |
| `AI_PAID_TIER` | não | `true` quando a chave de IA é de plano pago (ajusta o aviso de privacidade do assistente). |
| `APP_URL` | para Google com domínio próprio | Endereço público, sem barra no final. Na Vercel, o domínio de produção é usado se ela faltar. |
| `APP_URL_ANTERIOR` | só depois de trocar de domínio | O endereço antigo, que continua funcionando por inteiro junto com o novo. Ver [`docs/dominio-e-continuidade.md`](docs/dominio-e-continuidade.md). |
| `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` | não | IA externa pela Cloudflare Workers AI (cota gratuita). Liberação para o público no painel. |
| `CLOUDFLARE_AI_MODEL` | não | Modelo da Cloudflare (padrão `@cf/google/gemma-4-26b-a4b-it`; modelos pagos são recusados). |
| `AI_DAILY_NEURONS`, `AI_DAILY_NEURONS_PER_USER` | não | Tetos diários de neurônios do app (padrão 7.500, máx. 9.500) e por pessoa (padrão 750). |
| `ANTHROPIC_API_KEY` (ou `AI_API_KEY`) | não | Liga o assistente e as receitas com IA. |
| `AI_PROVIDER` | não | `anthropic` (padrão), `openai` (qualquer API compatível) ou `cloudflare`. Sem chave para o provedor indicado, vale a Cloudflare. |
| `AI_MODEL` | não (sim com `openai`) | Modelo. Padrão: `claude-opus-5-5`. |
| `AI_EFFORT` | não | `low` (padrão), `medium`, `high`, `xhigh`, `max`. Só Anthropic. |
| `AI_BASE_URL` | não | Endereço alternativo da API (proxy ou provedor compatível). |
| `AI_FALLBACK_MODEL` | não | Só com `openai`: modelo reserva quando o principal responde 429/5xx. |
| `AI_REASONING_EFFORT` | não | Só com `openai`: valor de `reasoning_effort` (ex.: `low`), se o provedor aceitar. |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | para notificações | Par gerado com `npm run vapid`. |
| `VAPID_SUBJECT` | não | `mailto:` ou `https://` do remetente. Padrão: `APP_URL`. |
| `CRON_SECRET` | para lembretes | Protege `/api/cron/*`. Enviado como `Authorization: Bearer ...`. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | para Google Agenda e login com Google | Cliente OAuth "Aplicativo da Web". |
| `GOOGLE_CALENDAR_SCOPE` | não | O app pede acesso só às agendas da própria pessoa (`calendar.events.owned`). `todas` volta à permissão pedida até a 1.2.1 (`calendar.events`). |
| `BREVO_API_KEY` (ou `RESEND_API_KEY`) | para e-mails | Liga confirmação de e-mail, nova senha e autorização do responsável. |
| `EMAIL_FROM` | com a chave acima | Remetente verificado no provedor, ex.: `NEXVITA <contato@exemplo.com>`. O nome `EMAIL_FORM` também é aceito. |
| `EMAIL_PROVIDER` | não | `brevo` ou `resend` (escolhido pela chave presente se faltar). |
| `EMAIL_DAILY_LIMIT` | não | Teto de e-mails por dia (padrão 250; a Brevo gratuita permite 300). |
| `ADMIN_SETUP_TOKEN` | para o painel | Token (24+ caracteres) que prova o controle do servidor: ativa o primeiro administrador em `/admin/ativar` e recupera o acesso de quem perdeu os aparelhos e os códigos. Só funciona junto com o login de uma conta administradora. Guarde em segredo. |
| `E2E_OUTBOX_SECRET` | só testes | Libera `/api/test/outbox`, que mostra só e-mails para domínios de teste (example.com). Sem ela, a rota não existe. |
| `E2E_DATABASE_URL` | só testes | Banco descartável dos testes ponta a ponta (nome terminando em `_test`). |
| `E2E_DATA_ENCRYPTION` | só testes | Modo da criptografia nos testes ponta a ponta (padrão `ativa`; vazia testa com ela desligada). |

## Desenvolvimento e testes

Requisitos: Node.js 20.9+ e PostgreSQL (local ou Neon).

```bash
cd project-2027
cp .env.example .env.local     # preencha DATABASE_URL e APP_SECRET
npm install
npm run db:migrate             # cria as tabelas e carrega exercícios e receitas
npm run dev                    # http://localhost:3000
```

O service worker (abertura imediata, modo offline e notificações) só roda na versão de produção: `npm run build && npm start`.

| Comando | O que faz |
|---|---|
| `npm run lint` | ESLint |
| `npm run typecheck` | Tipos do TypeScript (inclui as rotas do Next.js) |
| `npm test` | Testes unitários (Vitest): datas, recorrência, refeições, alergias, receitas, objetivos, planos de treino, progressão, recordes, equipamentos e substitutos, demonstrações, tabela TACO e busca de alimentos, código de barras, hidratação e voz, foto, idade, prontidão, lembretes, progresso do dia, gamificação, propostas e memória do assistente, busca de exercícios, tema, cadastro e segurança |
| `npm run test:integracao` | Testes de integração com PostgreSQL: cadastro e proteções contra abuso, configuração inicial por idade e objetivos, isolamento de dados entre contas (inclusive a memória do assistente), link do profissional, exportação e exclusão da conta, plano alimentar da semana, lembretes do cron, fichas/lembretes/rotina criados pelo assistente só após confirmação, diário no assistente por idade, água offline sem duplicar e tema |
| `npm run test:e2e` | Build de produção + testes ponta a ponta no navegador (Playwright: Android e iPhone 13 Pro Max) |
| `npm run test:e2e:remoto` | Os mesmos testes contra o app publicado, com uma conta de teste que é excluída no final (veja abaixo) |
| `npm run check` | lint + tipos + unitários + build |
| `npm run db:generate` | Gera uma migration depois de mudar `src/lib/db/schema.ts` |
| `npm run abertura` | Refaz a estrutura que aparece na hora em que o app é aberto (`public/abertura/`). O build já faz isso; ela não vai para o Git |
| `npm run splash` | Refaz as imagens de lançamento do iPhone (`public/icons/splash/`), depois de mudar a marca ou incluir um tamanho de tela em `src/lib/splash.ts` |
| `npm run chaves:abrir -- arquivo.html` | Abre a cópia cifrada das chaves pelo terminal (pede a senha) |
| `npm run banco:restaurar -- arquivo.p27` | Restaura a cópia do banco em um PostgreSQL novo e vazio, com conferência ([guia](docs/recuperacao-de-desastre.md)) |

**Testes de integração:** rodam as ações do servidor de verdade (com cookies e IP simulados) contra o banco de `INTEGRATION_DATABASE_URL` (padrão `postgresql://p27:p27@localhost:5432/project2027_integration_test`), que também é **apagado e recriado** a cada execução (o nome precisa terminar em `_test`). Uma conta tenta ler, alterar e apagar os dados de outra em todas as telas, usando os ids certos, e nada pode mudar; o envio de notificações usa um serviço de push simulado.

**Testes ponta a ponta:** precisam de um PostgreSQL local e do navegador do Playwright (`npx playwright install chromium` na primeira vez). Usam o banco de `E2E_DATABASE_URL` (padrão `postgresql://p27:p27@localhost:5432/project2027_test`), que é **apagado e recriado** a cada execução; por segurança, o nome precisa terminar em `_test`. Eles percorrem a página pública, cadastro e configuração inicial, abertura do app e troca de abas, painel, agenda, treino, alimentação (planejamento da semana, receitas e alergias, lista de compras), recuperação, evolução, assistente com confirmação, memória e ditado por voz, tema claro/automático, uso sem internet (água e séries do treino), link do profissional, segurança das rotas, cron, PWA, exportação e exclusão da conta (sempre no final). Uma varredura de acessibilidade (axe, WCAG 2.1 A/AA) passa por todas as telas do app e pelas páginas públicas, nos temas escuro e claro, e reprova qualquer problema sério ou crítico. Qualquer erro de JavaScript na página reprova o teste.

O perfil **iPhone 13 Pro Max** usa a tela, o toque e o navegador do iPhone emulados no Chromium, com as áreas seguras reais do aparelho (entalhe e barra de início). Ele confere o que o Safari lê para instalar o app (ícone 180 × 180, manifesto, abertura em tela cheia), que nenhuma tela role para o lado, que o conteúdo não fique sob a barra de status nem o menu sob a barra de início, que os campos tenham fonte de 16 px ou mais (abaixo disso o Safari dá zoom ao tocar) e as orientações de notificação no Safari e no app instalado. A instalação de verdade só dá para fazer no próprio aparelho.

**Contra o app publicado** (nada é apagado além da conta de teste que o próprio teste cria):

```bash
E2E_BASE_URL=https://project-2027-app.vercel.app \
E2E_CRON_SECRET='valor do CRON_SECRET' \
E2E_EXPECT_PUSH=1 E2E_EXPECT_AI=1 E2E_EXPECT_GOOGLE=1 \
npm run test:e2e:remoto
```

`E2E_EXPECT_*` dizem quais integrações devem estar configuradas no servidor (deixe de fora as que ainda não estão): o teste confere o estado real e, com `E2E_EXPECT_AI=1`, conversa com a IA de verdade e gera receitas. Cada execução cria uma conta nova (`e2e.…@example.com`), usa o app como uma pessoa comum e a exclui pela tela de Ajustes no final, mesmo se algum teste falhar. Se o cadastro estiver em modo `convite`, informe também `E2E_SIGNUP_CODE`.

### Estrutura

```
project-2027/
├── src/app/(site)/          apresentação, termos e privacidade (públicas)
├── src/app/(auth)/          entrar e cadastro
├── src/app/onboarding/      configuração inicial
├── src/app/(app)/           hoje, agenda, treino, nutricao, assistente, evolucao, recuperacao, ajustes
├── src/app/instrutor/       página do link do profissional (sem login)
├── src/app/api/             assistente, cron, push, google, export, health
├── src/lib/                 regras do app (datas, idade, refeições, nutrição, treinos,
│                            prontidão, lembretes), banco (Drizzle), IA, autenticação e segurança
├── drizzle/                 migrations SQL
├── src/middleware.ts        porta de entrada: conta conectada, desvios e política de segurança de cada página
├── public/sw.js             service worker: abertura imediata, tela offline e notificações
├── scripts/                 migrate, vapid, ícones, estrutura de abertura e imagens de lançamento
└── tests/                   unit/ (Vitest), integration/ (Vitest + PostgreSQL) e e2e/ (Playwright)
```

Tecnologias: Next.js 16 (App Router, Server Actions), React 19, TypeScript, Tailwind CSS 4, Framer Motion, Drizzle ORM com PostgreSQL (Neon em produção, driver node-postgres), SDK oficial da Anthropic e Web Push.

## Segurança e privacidade

- Acesso por código de uso único no e-mail (senha opcional, com scrypt); sessões guardadas no banco, com cookie `httpOnly`, `secure` e `SameSite=Lax`; limites de tentativas e as proteções descritas em [Cadastro, acesso por código e proteção contra abuso](#cadastro-acesso-por-código-e-proteção-contra-abuso).
- Dados de saúde tratados com consentimento específico (LGPD art. 11); regras próprias para menores de 18 anos; Termos de Uso em `/termos` e Política de Privacidade em `/privacidade`.
- Em **Ajustes → Segurança**: troca de senha e lista de aparelhos conectados, com opção de desconectar cada um. Um aparelho sem uso por 30 dias sai sozinho; em uso, a cada 180 dias é preciso entrar de novo. Criar ou trocar a senha e excluir a conta pedem a senha atual, um login de até 15 minutos ou um código enviado ao e-mail.
- Quem prova pela primeira vez que é dono do e-mail (código, link ou Google) fica com a conta; senha, aparelhos e acessos criados antes por outra pessoa com esse e-mail são desligados.
- Todo dado enviado é validado no servidor e sempre filtrado pelo usuário logado.
- Dados mais pessoais cifrados no banco com AES-256-GCM quando `DATA_ENCRYPTION=ativa`: diário, conversas com o assistente, peso, altura, sono, check-ins, anotações de saúde, alergias, metas, avisos, suporte, tarefas, compromissos, e-mail do responsável e e-mails das contas Google vinculadas. A chave fica só no servidor; diário, conversas, saúde e suporte usam uma chave por pessoa, então o dado de uma conta não abre no lugar do de outra. Nome, e-mail de acesso, data de nascimento, datas, números de treino e de alimentação e nomes de alimentos e fichas não são cifrados: o app precisa pesquisar, somar, ordenar e aplicar as regras de idade.
- Peso, altura, sono e check-ins ficam num campo lacrado por pessoa. `src/lib/health-numbers.ts` é o único caminho para gravar e ler esses campos.
- Tokens do Google cifrados com AES-256-GCM; o link do profissional é aleatório, guardado só como hash, com validade e revogação.
- Cabeçalhos de segurança: Content-Security-Policy com nonce, HSTS, `X-Frame-Options: DENY`, `Referrer-Policy`.
- **Ajustes → Seus dados:** exportação completa em JSON e exclusão definitiva da conta.
- Segredos só em variáveis de ambiente; `.env*` fica fora do Git.
- Registros de erro (Vercel e painel) passam por `src/lib/safe-log.ts`: sem valores das consultas ao banco, e-mails nem tokens. Nas telas, um erro técnico vira uma mensagem comum; só os textos escritos para a pessoa aparecem.
- Ataques simulados em `tests/e2e/seguranca-ataques.spec.ts` (painel, CSRF, XSS, SQL injection, força bruta, roubo de sessão): rodam só no servidor local, nunca contra o app publicado.
- Banco no Neon: conexão TLS com certificado verificado e criptografia em repouso do provedor. A Neon guarda as últimas 6 horas (plano gratuito; `docs/reversao.md`); para além disso, valem as cópias cifradas de Administração › Cópias (`docs/recuperacao-de-desastre.md`).
- Dependências de produção sem vulnerabilidades conhecidas (`npm audit --omit=dev`, dezembro de 2026).
- Isolamento entre contas testado em todas as áreas novas (notificações, suporte, relatórios, refeições, planos): uma conta nunca lê, altera nem abre o que é de outra.
- Painel da família: toda ação confere no servidor se o vínculo é daquele responsável e está ativo (e se o adolescente ainda é menor); o responsável de uma família não lê nem muda nada de outra, e o próprio adolescente não usa as ações do painel. Pedir a exclusão da conta do adolescente exige a senha do responsável, e o pedido perde efeito se ele deixar de acompanhar a conta. O tempo de uso guarda só o total de minutos por dia (90 dias), sem telas, horários ou conteúdo.
- Cada página e ação administrativa confere o papel no servidor e exige a verificação em duas etapas; as ações entram na auditoria (inclusive respostas de suporte, cupons, benefícios, recursos dos planos e novidades), assim como a abertura de cada página com dados de pessoas e as tentativas recusadas (uma vez por hora). A página só carrega os dados depois do registro.
- Limites contra abuso também no suporte (5 solicitações por dia) e nos cupons (10 tentativas por hora).
- Tetos por conta, bem acima do uso normal, para uma conta não esgotar os recursos gratuitos do app: 2.000 alterações por dia (textos longos contam a mais, 1 a cada 1.000 bytes), 100 fichas com até 60 exercícios cada, 20 treinos por dia, 10 aparelhos com notificação, 20 aparelhos conectados e 300 alterações por hora em cada link do profissional (`src/lib/limits.ts`).
- Contas de teste (domínios reservados como example.com) ficam marcadas e fora de todas as métricas e avaliações.
- Nenhum dado de saúde vai para provedores externos sem consentimento: IA só com consentimento em Ajustes › Assistente; notificações no celular levam só o texto do lembrete (a resposta do suporte nem isso).
- Envio de e-mails pela Brevo ativo em produção (veja [E-mails](#e-mails-confirmação-de-conta-nova-senha-e-autorização-do-responsável)): confirmação de cadastro, aviso de conta existente, nova senha, aviso de senha alterada e autorização do responsável.

## Problemas comuns

| Sintoma | O que fazer |
|---|---|
| Erro ao abrir o app logo após o deploy | Confira `DATABASE_URL` e `APP_SECRET` (32+ caracteres) em *Production* e faça Redeploy. `GET /api/health` responde `{"ok":true,"database":"ok"}` quando o banco está acessível. |
| "Notificações não configuradas no servidor" | Faltam `VAPID_PUBLIC_KEY` e `VAPID_PRIVATE_KEY` (ou o Redeploy depois de criá-las). |
| "Notificações bloqueadas neste navegador" | Libere em Configurações do Android → Apps → Chrome (ou NEXVITA) → Notificações, ou no cadeado ao lado do endereço. |
| Lembretes não chegam | Veja o histórico do cronjob no cron-job.org: `401` = `CRON_SECRET` diferente; `503` = `CRON_SECRET` não definido na Vercel. Confira também se o lembrete está ligado em **Ajustes → Notificações**. |
| App fora do ar perto do fim do mês, com erro de banco | A cota gratuita da Neon (100 CU-horas) acabou: confira o consumo no Neon Console. Com muitos usuários, migre para um plano pago da Neon (e, se preciso, da Vercel). Não reduza o intervalo do agendador abaixo de 15 minutos. |
| Muitas contas novas suspeitas | Defina `SIGNUP_MODE=convite` (com `SIGNUP_CODE`) ou `SIGNUP_MODE=fechado` e faça Redeploy; reduza `SIGNUP_HOURLY_LIMIT`. |
| Assistente diz "Limite de uso da API atingido" | A cota diária gratuita do Gemini acabou; volta sozinha no dia seguinte (o app tenta o modelo reserva antes de desistir). |
| Google: `redirect_uri_mismatch` | O URI no Google Cloud precisa ser exatamente `APP_URL` + `/api/google/callback` (mesmo domínio, `https`, sem barra extra). |
| Google desconecta toda semana | O app do Google Cloud está em modo *Teste*: mude para **Em produção** (veja [Google Agenda](#google-agenda)). |
| Assistente em "modo básico" | Falta a chave de IA (ou a IA foi desligada em **Ajustes → Assistente**). Use **Testar conexão** para ver o erro do provedor. |
| No iPhone não aparece a opção de notificações | Instale pela Tela de Início e abra o app por lá (iOS 16.4+). |
