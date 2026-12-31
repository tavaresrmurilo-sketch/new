# PROJECT 2027 — versão 1.2

Nova identidade visual, tela inicial refeita e pontuação calculada no servidor. Parte da 1.1, sem reconstruir o
app: domínio, contas, históricos, funcionalidades, integrações e proteções de menores continuam os mesmos.

## O que muda para quem usa

- **Aparência.** Fundo branco, detalhes em azul e verde e Times New Roman em todas as telas, nos e-mails, no
  relatório em PDF e na página sem conexão. A marca é um coração azul em contorno com o pulso verde, e o
  eletrocardiograma duplo fica no canto superior direito. O tema escuro continua disponível em Ajustes › Aparência.
- **Tela Hoje.** Pontos no símbolo dourado, saudação com o perfil ao lado, monitoramento diário (água e alimentação)
  e "Minha rotina" em ordem de horário, com cartões que abrem os detalhes e as ações. À vista ficam os
  compromissos do dia e a próxima refeição; "Ver o dia inteiro" mostra o resto. Sono, hábitos e tarefas sem hora
  ficam em "A qualquer hora", seguidos das ações rápidas e do acompanhamento.
- **O que mudou de lugar.** O calendário da semana saiu desta tela (continua na Agenda). As notificações ficam em
  "Mais" e no menu lateral, com um ponto verde quando há não lidas. "Personalizar o painel" foi para o fim da
  tela, com as mesmas opções: mostrar, esconder e mudar a ordem.
- **Menores de 18 anos.** O cartão da alimentação se chama "Refeições": calorias não aparecem em tela nenhuma.
- **Pontos.** Até 100 por dia, por organização e constância. As regras estão em
  [`pontuacao-e-ranking.md`](pontuacao-e-ranking.md).
- **Ranking.** Opcional, só para maiores de 18 anos e com apelido sorteado.
- **Abertura.** Da segunda vez em diante, a estrutura da tela (marca, título, menu e o lugar dos cartões) aparece
  no toque do ícone, na aparência escolhida, e os dados entram assim que chegam. No iPhone, uma imagem de lançamento
  com o fundo e o coração do app ocupa o instante anterior.
- **Troca de abas.** As telas que a pessoa mais abre ficam prontas antes do toque. Nas outras, a aba acende na hora
  e, se a resposta demorar, aparece a estrutura da próxima tela, já com o título dela. Toda tela nova começa no
  topo, com a marca inteira à vista; voltar mantém o ponto da leitura. Nos Ajustes, a tela não volta mais sozinha ao
  topo quando o app termina de carregar.

No iPhone de quem já instalou o app, o ícone, a barra de status e a imagem de lançamento só mudam quando ele é
adicionado de novo à Tela de Início; até lá, o alto da tela fica azul-escuro atrás da hora, porque o iOS guarda o
estilo com letras brancas. No Android, a troca do ícone é automática e pode levar alguns dias.

## Abertura e troca de telas: como funciona

| Etapa | Onde | O que faz |
|---|---|---|
| Porta de entrada | `src/middleware.ts` | Função pequena e separada (63 KB; eram 463 KB), no ambiente leve do Next (edge), que não carrega o servidor nem o banco: leva o endereço do site para Hoje, manda quem não entrou para Entrar e define a política de segurança da página. Só vê se há um cookie; quem confere a sessão é cada tela |
| Estrutura de abertura | `scripts/gerar-abertura.tsx`, `src/lib/client/opening.ts`, `public/sw.js` | O build monta uma página estática por tela do menu, com os componentes do próprio app e sem nenhum dado da pessoa. Com a conta conectada, o aparelho guarda a de Hoje e a da tela atual. Ao abrir o app, o service worker a entrega na hora e pede a página de verdade ao mesmo tempo; quando ela chega, toma o lugar. Sair da conta apaga o que estava guardado |
| Imagem de lançamento | `src/lib/splash.ts`, `npm run splash` | Uma imagem por tamanho de tela de iPhone, clara e escura |
| Moldura antes dos dados | `src/app/(app)/layout.tsx`, `src/lib/auth/session.ts` | A marca e o menu saem do servidor sem esperar o banco. Sessão, conta e perfil vêm numa consulta só, e `src/instrumentation.ts` acorda o banco assim que o servidor liga |
| Telas mais usadas | `src/components/shell/smart-preload.tsx`, `src/lib/client/most-used.ts` | Com a tela atual pronta, busca as três que a pessoa mais abre, uma de cada vez. Nada disso acontece com a economia de dados ligada, em conexão muito lenta ou sem internet. Um registro descarta o que estava pronto; sem registro, vale por três minutos. A contagem de uso fica só no aparelho |
| Próxima tela | `src/components/shell/screen-swap.tsx`, `route-skeleton.tsx`, `section-top.tsx` | Depois de 200 ms de espera, mostra a estrutura da próxima tela. O título e as abas são os mesmos componentes da tela de verdade, então ficam no lugar quando ela chega. Numa ficha, receita ou artigo, o título chega com os dados |

Medidas de antes e depois, na mesma bancada (Chromium com tela de celular, um ano de histórico, servidor local com
os tempos de início a frio vistos na hospedagem; mediana de 10 aberturas, em duas rodadas). Com o servidor parado há
uma faixa: o menor valor supõe que a nova porta de entrada liga em 60 ms, e o maior, que ela demora o mesmo que a
anterior (490 ms). O tempo real só aparece nos registros da hospedagem, com o app em uso:

| Situação | Primeira imagem | Dados na tela |
|---|---|---|
| Servidor parado, 4G | 2,9 s → 0,13 a 0,14 s | 3,0 s → 1,5 a 2,1 s |
| Servidor parado, 4G ruim | 3,2 s → 0,13 a 0,14 s | 3,3 s → 2,0 a 2,4 s |
| Servidor ativo, 4G | 0,42 s → 0,12 s | 0,58 s → 0,44 s |
| Servidor ativo, 3G | 1,3 s → 0,13 s | 1,6 s → 1,5 s |
| Troca de aba já preparada, 4G | 0,05 a 0,09 s → 0,02 a 0,03 s | 0,37 a 0,39 s → 0,08 a 0,10 s |
| Troca de aba já preparada, 3G | 0,05 a 0,09 s → 0,02 a 0,03 s | 0,8 a 1,1 s → 0,09 a 0,11 s |

Na primeira abertura depois de instalar ou atualizar, a estrutura ainda não está guardada: com o servidor parado, a
primeira imagem leva de 1,4 a 1,9 s (eram 2,9 s).

O tempo de montar as telas no servidor também caiu (mesmo banco, um ano de histórico): Hoje, 68 → 42 ms; Nutrição,
47 → 24 ms; Receitas, 36 → 23 ms; as outras, iguais ou um pouco menores. O ganho veio de não repetir contas: os
alérgenos de cada ingrediente (`src/lib/nutrition/engine.ts`), os formatadores de fuso (`src/lib/dates.ts`) e os de
número (`src/lib/number.ts`).

Para quem for mexer:

- Os links do app usam `@/components/ui/link`; o ESLint recusa o `next/link` direto. O padrão do Next buscava de
  novo todas as telas à vista a cada registro.
- `loading.tsx` não é usado: com ele, o React segura a tela nova por pelo menos 300 ms.
- O build avisa que o nome `middleware.ts` é antigo. É esperado: o nome novo, `proxy.ts`, só roda no Node.js, com a
  função maior. Se uma versão futura do Next deixar de aceitar o nome antigo, basta renomear o arquivo e a função.
- O service worker nunca guarda páginas nem respostas com dados. A resposta que espera a estrutura fica na memória
  por até 20 segundos.
- O título de cada tela fica em `section-top.tsx`, e a tela o mostra com `<SectionTop path="…" />`. Assim a estrutura
  de espera já traz o título certo; `tests/unit/estrutura-das-telas.test.ts` confere todas.
- **Voltar no ponto da leitura.** Quem devolve a rolagem é o navegador, e ele guarda a posição só quando o endereço
  muda. Se a estrutura da próxima tela aparece antes disso, o app anota o ponto no histórico (`noteReadingPoint`) e o
  devolve no "voltar". Quando os dados da tela anterior foram descartados por um registro, a estrutura fica presa ao
  alto da janela num espaço comprido (`WaitingScreen`), para a posição caber.
- Uma tela nova no menu ganha a estrutura de abertura sozinha; o desenho dela fica em `BODIES`
  (`route-skeleton.tsx`). Os testes estão em `tests/unit/abertura.test.ts`, `service-worker.test.ts`,
  `middleware.test.ts` e `tests/e2e/abertura.spec.ts`.

## Banco de dados

Uma migração que só acrescenta: `0030` (tabelas `point_accounts`, `point_days` e `ranking_members`). Nenhuma
tabela existente muda e não há variável nova.

## Publicação

1. Conferir a prévia.
2. Criar um ponto de restauração no Neon (branch a partir da principal, com vencimento).
3. Fazer o merge do PR na `main`. A Vercel aplica a migração `0030`, compila e publica.
4. Conferir `/api/health`, a versão em Ajustes › Sobre, a abertura pelo ícone (duas vezes seguidas), Hoje, Pontos,
   Treino, Alimentação, Assistente, Ajustes, uma conta de adolescente (sem ranking) e um e-mail real.
5. Avisar as pessoas da mudança na política de privacidade e nos termos (Administração › Comunicados).

## Reversão

Direta, pelo passo 2 de [`reversao.md`](reversao.md) ("Instant Rollback"). A versão anterior ignora as tabelas
novas. O que foi registrado na 1.2 continua aberto e editável, e os pontos voltam a aparecer se a 1.2 for
publicada de novo.

## Versão 1.2.1: duas correções

Sem funções novas, sem mudança no visual, sem migração e sem variável nova.

### Quem está com o app aberto durante uma publicação

Cada ação do servidor (salvar, concluir, adicionar) tem um identificador, e a tela aberta o usa para pedir a ação. O
Next sorteia a chave que forma esses identificadores e a troca a cada 14 dias, ou quando o cache da compilação se
perde. Quando isso acontecia, todos mudavam de uma vez e a tela aberta desde a versão anterior não conseguia salvar.

- A chave agora é derivada do `APP_SECRET` por um caminho sem volta (`src/lib/actions-key.ts`, usada só na compilação
  por `next.config.ts`). O mesmo ambiente gera sempre os mesmos identificadores.
- A tela aberta salva no servidor novo, passa sozinha para a versão nova, e a confirmação ("Perfil atualizado.")
  aparece nela (`src/lib/client/notices.ts`).
- Uma ação renomeada, movida de arquivo ou removida continua sendo desconhecida para a tela antiga. Nesse caso nada é
  executado, e o app diz que foi atualizado e oferece "Recarregar". O que foi digitado continua no campo, e a água
  registrada fica no aparelho e é enviada na abertura seguinte.
- Trocar o `APP_SECRET` muda todos os identificadores: vale o mesmo aviso.
- O registro de cada compilação na Vercel termina com uma linha como `Ações do servidor: 218 | chave 1a2b… |
  identificadores 3c4d…` (`scripts/impressao-das-acoes.mjs`). Com a mesma chave da publicação anterior, quem estiver
  com o app aberto continua salvando. Se só os identificadores mudaram, alguma ação foi criada, renomeada ou removida.
- Na publicação da própria 1.2.1, as telas abertas desde a versão anterior ainda têm os identificadores sorteados, e
  o aviso que aparece nelas é o antigo. Melhor publicar num horário de pouco uso.
- Depois dela, todos só mudam juntos se o `APP_SECRET` mudar ou se uma atualização do Next mudar a forma de criá-los.
  A impressão no registro da compilação mostra isso antes de a versão entrar no ar.

Quem chama uma ação direto, sem formulário nem `ConfirmButton`, deve mostrar a falha com `showFailure`. As que não
tratam a falha caem na tela de erro do app, que reconhece o caso.

### Conexão com o banco que falha ao abrir

Abrir uma conexão pode falhar uma vez sem defeito nenhum: o banco está acordando, a rede piscou ou a hospedagem
congelou o servidor no meio da abertura. Antes, a tela inteira dava erro.

- `src/lib/db/retry.ts` tenta abrir de novo, até três vezes. Quando a espera se esgota (8 segundos), só mais uma.
- Só a abertura é repetida, antes de qualquer consulta ser enviada: nada é gravado em dobro. Uma consulta já enviada
  nunca é repetida.
- Senha, permissão ou nome do banco errados não são repetidos.
- Cada repetição deixa uma linha `[db]` nos registros da hospedagem, sem dados pessoais.

Testes: `tests/unit/app-atualizado.test.ts`, `tests/unit/db-conexao-instavel.test.ts` e
`tests/e2e/atualizacao.spec.ts`.
