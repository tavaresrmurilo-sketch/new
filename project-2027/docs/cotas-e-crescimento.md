# Cotas gratuitas e crescimento

O app usa os planos gratuitos da Vercel (hospedagem), da Neon (banco), da Brevo (e-mails) e da Cloudflare (IA). Nos quatro, passar do limite não gera cobrança: o serviço para. Este documento diz o que o app mede, quando avisa, o que poupa sozinho e o que mudar quando um plano mudar.

## As cotas

| Cota | Limite gratuito | Período | Se acabar |
|---|---|---|---|
| Chamadas da hospedagem | 1.000.000 | Últimos 30 dias | O app sai do ar. Quem religa é o titular, no painel da Vercel |
| Processador da hospedagem | 4 h | Últimos 30 dias | O mesmo |
| Memória da hospedagem | 360 GB-h | Últimos 30 dias | O mesmo |
| Horas do banco | 100 CU-h | Mês (UTC) | O banco para até o dia 1º |
| Dados enviados pelo banco | 5 GB | Mês (UTC) | O banco para até o dia 1º |
| Espaço do banco | 1 GB | Não renova | O banco não aceita registros novos |
| E-mails | 300 por dia (o app usa até 250) | Dia (UTC: renova às 21h de Brasília) | Ninguém recebe código até renovar |
| IA | 10.000 neurônios por dia (o app usa até 7.500) | Dia (UTC: renova às 21h de Brasília) | O assistente responde no modo básico |

As cotas da Vercel são da **conta inteira**: outros projetos da mesma conta gastam delas, e o app não os enxerga. O plano gratuito da Vercel é para uso pessoal e não comercial ([termos](https://vercel.com/legal/terms)).

## Como o app mede

- **Hospedagem e banco** (`src/lib/meter.ts`): nem a Vercel nem a Neon informam o app de quanto já foi. Cada servidor conta os próprios pedidos, o processador, o tempo ligado, o que o banco enviou e por quanto tempo ele ficou acordado. A soma vai para `api_usage` depois da resposta, no máximo a cada 5 segundos e só com o banco já acordado. Medir não atrasa ninguém.
- **E-mails e IA** já eram contados um a um.
- **Espaço**: o tamanho do banco, consultado na hora.

Os números da hospedagem e do banco ficam **um pouco abaixo dos reais**: o que um servidor contou e não somou se perde quando a hospedagem o desliga. Os exatos estão em Vercel › Usage e no Neon Console.

## Como o app prevê

O ritmo de um dia é a média dos três últimos dias completos ou, se já for mais, o gasto de hoje até agora: um dia de divulgação aparece na hora. Com esse ritmo, o painel mostra quanto da cota terá ido no fim do período e em que dia ela acaba.

Em **Administração › Sistema › Cotas gratuitas** ficam as oito cotas, o nível de economia, o freio e **quantas pessoas ativas por dia cabem**. Essa conta usa os 7 últimos dias completos e só aparece com 10 pessoas ativas por dia ou mais: com menos, o gasto fixo (agendador, publicações) esconde o de cada pessoa. As horas do banco ficam fora dela, porque o banco acordado atende uma pessoa ou cem pelo mesmo preço.

**Pessoa ativa** é quem abriu o app no dia, não quem tem conta. Quem só tem conta ocupa espaço no banco e recebe lembretes, mas quase não gasta hospedagem.

## O que acontece sozinho

| Situação | O que o app faz | Quando volta |
|---|---|---|
| 80% de uma cota já usados, ou previsão de acabar antes da hora. Na IA, só quando a do dia acaba | Aviso aos administradores, na central e no celular | Quando o sinal volta ao normal |
| 95% usados (nos e-mails, 100%), ou fim previsto para os próximos 3 dias | O aviso passa a grave e chega de novo | O mesmo |
| Hospedagem ou dados do banco: previsão de 80% do período | Nível **atenção**: só a tela mais provável fica pronta antes do toque | 10 pontos abaixo |
| Hospedagem ou dados do banco: previsão de acabar antes | Nível **economia**: nenhuma tela é adiantada. Trocar de aba espera o servidor por um instante | 10 pontos abaixo |
| 80% do espaço do banco | Os lembretes que se repetem todo dia (água, refeições, treino, sono, hábitos e resumos) ficam 30 dias na central, e não 90. Agenda, suporte, convites, comunicados e avisos do sistema não mudam | Abaixo de 80% |
| 90% do espaço, ou 90% de uma cota que vai acabar antes da hora | **Freio**: novos cadastros param, e cada conta faz até 300 alterações por dia em vez de 2.000 | Abaixo de 85% |
| Metade da IA do dia | Consultas simples ("qual é meu treino de hoje?") são respondidas pelo próprio app, com os mesmos dados | 21h de Brasília |
| 60% da IA do dia | Cada pessoa pode usar até um terço do limite dela | 21h de Brasília |
| 60% dos e-mails do dia | Contas novas esperam, e quem já tem conta continua recebendo códigos | 21h de Brasília |

Nenhuma função é desligada, e nada do que a pessoa registrou se perde: o nível de economia mexe só no que é adiantado. As regras estão em `src/lib/admin/consumption.ts` (cotas, nível e freio), `src/lib/economy.ts` (telas adiantadas), `src/lib/notifications.ts` (histórico dos lembretes) e `src/lib/ai/quota-math.ts` (IA).

## Muita gente de uma vez

Três trabalhos crescem com o número de contas, e não com o de pessoas ativas. A hospedagem encerra um pedido aos 5 minutos, e cada um deles cabe nesse tempo:

- **Visita do agendador** (`src/app/api/cron/reminders/route.ts`): a resposta sai em até 20 segundos, porque o cron-job.org desiste de esperar aos 30 e conta como falha, e o envio continua depois dela. Aos 4 minutos a visita para de começar envios; o que faltou sai na seguinte, 15 minutos depois. No cron diário, o resumo da manhã usa no máximo 2 minutos.
- **Comunicado com notificação** (`src/app/admin/actions.ts`): a tela responde em até 15 segundos e o envio continua. A vaga de um comunicado por dia é marcada antes de começar: se o envio for interrompido, um segundo clique não manda tudo de novo.
- **Cópia do banco** (`src/lib/backup/db-file.ts`): as linhas vão para o compressor em blocos, e não uma a uma. Cada cópia gasta, dos dados que o banco envia no mês, cerca de 1,7 vez o tamanho dele.

## O que já foi feito para gastar menos

- **O servidor dorme entre um pedido e outro.** As conexões com o banco atravessam a pausa (`src/lib/db/reuse.ts`). Antes, cada uso segurava o servidor ligado por um segundo ou mais, e a memória é cobrada pelo tempo ligado.
- **A porta de entrada só trabalha para páginas** (`src/middleware.ts`). Trocar de tela e salvar um registro não passam mais por ela, e cada passagem contava como uma chamada. A sessão é conferida pela própria tela e por cada registro.
- **Telas adiantadas pelo hábito de cada pessoa** (`src/lib/client/next-screen.ts`), calculado no aparelho.
- **As telas leem só as colunas que mostram.**
- **Lembretes** (`src/lib/reminders-data.ts`): uma leitura para todas as contas, no lugar de várias por conta. Uma visita do agendador sem nada a enviar não acorda o banco (`src/lib/visits.ts`).
- **IA** (`src/lib/ai/tool-choice.ts`): cada pedido leva só as ferramentas do assunto da conversa, e o assistente abre as outras quando precisa.

## Quando um plano mudar

Mudar de plano não muda o app. Mude só as variáveis, para os avisos e o freio usarem os limites novos:

| Variável | Padrão (plano gratuito) |
|---|---|
| `DATABASE_STORAGE_MB` | 1024 |
| `DATABASE_COMPUTE_HOURS` | 100 |
| `DATABASE_TRANSFER_GB` | 5 |
| `HOSTING_CALLS` | 1000000 |
| `HOSTING_CPU_HOURS` | 4 |
| `HOSTING_MEMORY_GB_HOURS` | 360 |
| `EMAIL_DAILY_LIMIT` | 250 |
| `AI_DAILY_NEURONS` | 7500 (o app não passa de 9500) |
| `AI_DAILY_NEURONS_PER_USER` | 750 |

Em planos pagos, o excesso **é cobrado**: defina antes um teto de gasto no painel do provedor.

Trocar de provedor de banco exige mais do que o endereço. `hasConnectionPooler` (`src/lib/db/reuse.ts`) reconhece só o endereço com pool da Neon; em outro provedor, as conexões voltam a fechar depois de um segundo até esse ponto ser ajustado.

## Testes

| O quê | Arquivo |
|---|---|
| Previsão, níveis, freio e capacidade | `tests/unit/consumo.test.ts` |
| Medidor, avisos e freio no banco | `tests/integration/cotas.test.ts` |
| Telas adiantadas | `tests/unit/abertura.test.ts`, `tests/e2e/abertura.spec.ts` |
| Conexões que atravessam a pausa | `tests/integration/uso-do-banco.test.ts` |
| Visitas do agendador sem acordar o banco | `tests/integration/visitas-sem-banco.test.ts` |
| Lembretes em grupo | `tests/integration/lembretes-em-grupo.test.ts` |
| Envios a muita gente | `tests/integration/envio-demorado.test.ts`, `tests/unit/resposta-a-tempo.test.ts` |
| Histórico dos lembretes com o banco perto de encher | `tests/integration/central-notificacoes.test.ts` |
| Economia da IA | `tests/unit/economia-da-ia.test.ts` |
| Telas e registros sem sessão | `tests/e2e/seguranca-ataques.spec.ts` |
