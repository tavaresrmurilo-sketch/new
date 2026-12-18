# Procedimento de reversão de atualizações

Como desfazer uma publicação do PROJECT 2027 com segurança, sem perder dados. Vale para a versão 1.0 em diante.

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
- Se algum dado foi alterado por engano, use a restauração do Neon (Branches › Restore / point-in-time). O período disponível depende do plano. Teste antes num branch do Neon.
- Registre o ocorrido. Se houve risco a dados pessoais, siga `docs/protecao-de-dados/plano-de-incidentes.md`.

## 5. Depois da reversão

- Rode os testes contra produção (`npm run test:e2e:remoto`, ver README) ou confira manualmente: entrar com código, Hoje, Treino, Alimentação, Ajustes.
- Corrija o problema num novo PR e publique de novo.
