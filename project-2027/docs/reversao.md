# Procedimento de reversão de atualizações

Como desfazer uma publicação do NEXVITA com segurança, sem perder dados. Vale para a versão 1.0 em diante. Se a infraestrutura se perdeu (banco, hospedagem ou chaves), o guia é outro: [`recuperacao-de-desastre.md`](recuperacao-de-desastre.md).

## Por que a reversão é segura

- **Migrações só acrescentam** (tabelas e colunas novas, nunca apagam nem renomeiam). A versão anterior do código continua funcionando com o banco atualizado.
- **Funcionalidades com chave** podem ser desligadas sem publicar nada, em Administração › Sistema › Funcionalidades: cadastro, IA externa, link do profissional, Google Agenda, comunicados, vitrine de planos e outras.
- Os dados ficam no Neon e não dependem da versão publicada.

## 1. Desligar só a parte com problema (mais rápido)

Em `/admin/sistema`, desligue a funcionalidade afetada. Exemplos:

- cadastros com problema: desligue "Cadastro" (ou use `SIGNUP_MODE=fechado` na Vercel e publique de novo);
- IA: desligue "IA externa para o público".

Quem já usa o app continua entrando.

## 2. Voltar a versão publicada (Vercel)

1. Abra o projeto na Vercel › **Deployments**.
2. Encontre a última publicação boa (marcada como Production antes da atual).
3. Menu **⋯ › Instant Rollback** (ou "Promote to Production"). A troca é imediata e não roda o build de novo, então nenhuma migração é aplicada.
4. Confira `https://project-2027-app.vercel.app/api/health` (deve responder `{"ok":true,"database":"ok"}`).

Limites do plano gratuito (Hobby):

- A volta imediata pode valer só para a publicação logo anterior.
- A Vercel apaga publicações antigas por conta própria. Ela guarda as 3 últimas de produção, as 3 últimas criadas e as que têm um endereço apontado; passando do limite de espaço da conta, as outras saem na hora ([regra de retenção](https://vercel.com/docs/deployment-retention)). Não conte com uma publicação de semanas atrás.
- Uma publicação apagada que tinha ficado pronta pode ser recuperada por até 30 dias, em **Settings › Security › Recently Deleted Deployments** ([prazos](https://vercel.com/docs/deployment-retention#restoring-a-deleted-deployment)). Ela volta com o código antigo e o banco atual: recupere só para guardar ou conferir, e nunca a promova sem revisar.
- O código de todas as versões continua no Git. Se a publicação de que você precisa não existir mais, use o passo 3.

## 3. Reverter o código (Git)

1. No GitHub, abra o PR da atualização › **Revert**, e faça o merge do PR de reversão (ou `git revert <commit>` num branch e PR).
2. A Vercel publica de novo a partir da `main`.
3. As migrações não voltam (são aditivas). Colunas e tabelas novas ficam sem uso, sem prejuízo.

## 4. Dados

- Nunca apague tabelas ou colunas para "voltar": a versão anterior não precisa disso.
- Se algum dado foi alterado por engano, use a restauração do Neon. **No plano gratuito, só dá para voltar até 6 horas**: aja no mesmo dia.
  1. No Neon, crie uma branch a partir de um horário anterior ao problema (**Branches › New branch › Past data**). A produção não é tocada.
  2. Confira os dados nessa branch e só então decida entre copiar o que falta ou restaurar a principal.
  3. Apague a branch de conferência: ela guarda dados pessoais.
- Esse caminho foi testado em 22/12/2026: branch separada do dia 18/12, com esquema idêntico, as 24 migrações da época, nenhuma linha órfã e uma conta de teste já excluída de volta. A branch foi apagada em seguida.
- **Voltar para antes das passkeys (migração `0025`):** pode reverter sem mexer no banco. A versão anterior ignora as tabelas novas; o painel volta a pedir o aplicativo autenticador. As chaves antigas continuam recusadas (de propósito) e os códigos de recuperação continuam valendo.
- **Voltar da 1.3 para a 1.2.1 (migração `0031`):** direto, sem mexer no banco. A 1.2.1 ignora as colunas novas, e quem estiver com o app aberto continua salvando: a tela se recarrega na versão que voltou. O nome volta a ser o anterior. Para ensaiar a troca com abas abertas, controle o navegador sem conectar a ferramenta ao service worker, como o Playwright faz sozinho: essa conexão trava o recarregamento de algumas abas (13 de 20 voltas com ela, nenhuma de 74 sem ela). Um cuidado com os compromissos "Sem lembrete" está em [`versao-1.3.md`](versao-1.3.md).
- **Voltar da 1.2.1 para a 1.2:** direto, sem mexer no banco. Quem estiver com a 1.2.1 aberta e tentar salvar vê "O app foi atualizado" e o botão "Recarregar".
- **Voltar da 1.2 para a 1.1 (migração `0030`):** direto, sem mexer no banco. A 1.1 ignora as tabelas de pontos e de ranking, e nada do que foi registrado se perde.
- **Voltar da 1.1 para a 1.0:** direto, sem mexer no banco. A 1.1 não tem migração; o que foi registrado nela continua aberto e editável na 1.0. Ensaiado em 24/12/2026 em banco local com um ano de histórico, com a criptografia desligada e ligada: nenhuma linha perdida na ida, na volta nem ao avançar de novo.
- **Voltar para antes da proteção dos dados (migrações `0026` e `0029`):** depende do estado da criptografia. Veja o passo a passo abaixo.
- Antes de uma migração arriscada, crie uma branch manual: ela não vence em 6 horas (apague depois de validar).
- Registre o ocorrido. Se houve risco a dados pessoais, siga `docs/protecao-de-dados/plano-de-incidentes.md`.

## 5. Proteção dos dados: qual volta usar

A versão com proteção dos dados é publicada com a criptografia **desligada**; ela só é ligada depois da cópia conferida das chaves. Cada momento tem a sua volta:

| Momento | O que fazer |
|---|---|
| Publicada, criptografia desligada | Volte direto (passo 2). O banco não precisa de nada: a versão anterior funciona com as colunas novas. |
| Criptografia ligada, problema só com ela | Volte para a publicação imediatamente anterior (passo 2): é a mesma versão com a criptografia desligada, que lê os dois formatos. |
| Criptografia ligada, voltar para uma versão sem proteção | Desfaça antes, como abaixo. Uma versão sem proteção **não sabe ler** dados cifrados. |

Para desfazer a criptografia:

1. Na Vercel, mude `DATA_ENCRYPTION` para `desfazer` e publique. **Não remova a `DATA_ENCRYPTION_KEY`.**
2. Espere a tarefa diária ou chame `/api/cron/daily` com o `CRON_SECRET`. Repita até a resposta mostrar `"pending":0,"failed":0`.
3. Confira em Administração › Cópias: **0 dados cifrados**. Os textos voltam ao normal, e peso, altura, sono e check-ins voltam às colunas de sempre.
4. Só então volte a versão (passo 2 ou 3).

Volte se, depois de publicar, acontecer algum destes:

- `/api/health` com erro por mais de 5 minutos;
- pessoas sem conseguir entrar, ou páginas principais com erro;
- textos começando com `p27c1.` em qualquer tela;
- aviso grave em Administração › Sistema sem outra causa.

**Ensaio de 23/12/2026** (banco e servidores locais, uma conta com um ano de histórico e outra de adolescente): a versão `025947b` deu lugar à nova, a criptografia foi ligada, desfeita, ligada de novo com uso normal pela tela e desfeita outra vez, e a `025947b` voltou ao ar. Depois da primeira volta, as 60 tabelas de dados ficaram idênticas às de antes. A exportação de cada conta saiu igual em todas as versões. O que foi escrito com a proteção ligada continuou legível na versão antiga. A volta imediata, segunda linha da tabela, também foi ensaiada: com a criptografia desligada, os dados cifrados apareceram certos, o que se escreveu nesse estado entrou em texto comum e foi cifrado quando ela voltou a ser ligada.

## 6. Depois da reversão

- Rode os testes contra produção (`npm run test:e2e:remoto`, ver README) ou confira manualmente: entrar com código, Hoje, Treino, Alimentação, Ajustes.
- Corrija o problema num novo PR e publique de novo.
