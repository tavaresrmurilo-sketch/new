# PROJECT 2027 — versão 1.2

Nova identidade visual, tela inicial refeita e pontuação calculada no servidor. Parte da 1.1, sem reconstruir o
app: domínio, contas, históricos, funcionalidades, integrações e proteções de menores continuam os mesmos.

## O que muda para quem usa

- **Aparência.** Fundo branco, detalhes em azul e verde e Times New Roman em todas as telas, nos e-mails, no
  relatório em PDF e na página sem conexão. A marca é um coração azul com o pulso verde, e o
  eletrocardiograma duplo fica no alto das telas. O tema escuro continua disponível em Ajustes › Aparência.
- **Tela Hoje.** Perfil ao lado da saudação, pontos no símbolo dourado, água e alimentação no alto, ações rápidas
  e a rotina do dia em ordem de horário, com cartões que abrem os detalhes. O calendário da semana saiu desta
  tela (continua na Agenda). "Personalizar o painel" continua igual: mostrar, esconder e mudar a ordem.
- **Pontos.** Até 100 por dia, por organização e constância. As regras estão em
  [`pontuacao-e-ranking.md`](pontuacao-e-ranking.md).
- **Ranking.** Opcional, só para maiores de 18 anos e com apelido sorteado.

O ícone de quem já instalou o app no iPhone só troca quando ele é adicionado de novo à Tela de Início. No
Android, a troca é automática e pode levar alguns dias.

## Banco de dados

Uma migração que só acrescenta: `0030` (tabelas `point_accounts`, `point_days` e `ranking_members`). Nenhuma
tabela existente muda e não há variável nova.

## Publicação

1. Conferir a prévia.
2. Criar um ponto de restauração no Neon (branch a partir da principal, com vencimento).
3. Fazer o merge do PR na `main`. A Vercel aplica a migração `0030`, compila e publica.
4. Conferir `/api/health`, a versão em Ajustes › Sobre, Hoje, Pontos, Treino, Alimentação, Assistente, Ajustes, uma
   conta de adolescente (sem ranking) e um e-mail real.
5. Avisar as pessoas da mudança na política de privacidade e nos termos (Administração › Comunicados).

## Reversão

Direta, pelo passo 2 de [`reversao.md`](reversao.md) ("Instant Rollback"). A versão anterior ignora as tabelas
novas. O que foi registrado na 1.2 continua aberto e editável, e os pontos voltam a aparecer se a 1.2 for
publicada de novo.
