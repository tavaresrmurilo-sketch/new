# Procedimento de reversão de atualizações

Como desfazer uma publicação do PROJECT 2027 com segurança, sem perder dados. Vale para a versão 1.0 em diante. Se a infraestrutura se perdeu (banco, hospedagem ou chaves), o guia é outro: [`recuperacao-de-desastre.md`](recuperacao-de-desastre.md).

## Por que a reversão é segura

- **Migrações só acrescentam** (tabelas e colunas novas, nunca apagam nem renomeiam). A versão anterior do código continua funcionando com o banco atualizado.
- **Funcionalidades com chave** podem ser desligadas sem publicar nada, em Administração › Sistema › Funcionalidades: cadastro, IA externa, link do profissional, Google Agenda, comunicados, monetização e outras.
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

Observação: no plano gratuito (Hobby), a Vercel pode limitar a volta à publicação imediatamente anterior. Se precisar de uma mais antiga, use o passo 3.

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
- **Voltar para antes da proteção dos dados (migrações `0026` e `0029`):** com a criptografia ainda desligada, volte direto. Com ela ligada, a versão anterior não sabe ler os dados cifrados. Antes de voltar, defina `DATA_ENCRYPTION=desfazer` na Vercel, publique e espere a tarefa diária (ou chame `/api/cron/daily`) até Administração › Cópias mostrar **0 dados cifrados**: os textos voltam ao normal, e peso, altura, sono e check-ins voltam às colunas de sempre. Só então volte. Não remova a `DATA_ENCRYPTION_KEY`.
- Antes de uma migração arriscada, crie uma branch manual: ela não vence em 6 horas (apague depois de validar).
- Registre o ocorrido. Se houve risco a dados pessoais, siga `docs/protecao-de-dados/plano-de-incidentes.md`.

## 5. Depois da reversão

- Rode os testes contra produção (`npm run test:e2e:remoto`, ver README) ou confira manualmente: entrar com código, Hoje, Treino, Alimentação, Ajustes.
- Corrija o problema num novo PR e publique de novo.
