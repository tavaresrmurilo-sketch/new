# PROJECT 2027 — versão 1.1

Evolução da 1.0, sem reconstruir o app: domínio, identidade visual, contas, históricos, funcionalidades e
proteções de menores continuam os mesmos. **Não há migração de banco nem variável nova**: as preferências
novas ficam em um campo que já existia (`profiles.ui_prefs`).

## O que muda para quem usa

- **Importar ficha.** PDF, foto, captura de tela e documento digitalizado são lidos no próprio
  aparelho; o arquivo não é enviado. Cada leitura mostra o que ficou sem dúvida e o que falta
  conferir, com o motivo e o trecho original ao lado. Exercícios repetidos e fichas iguais a uma que já
  existe são apontados. Nada é salvo antes da revisão.
- **Relatórios de evolução.** Semana, mês, 3 meses e ano, com gráficos de cargas, repetições, frequência,
  volume e desempenho por exercício, tabela acessível em cada gráfico e PDF.
- **Assistente com o histórico de treinos.** "Evoluí no supino?", "onde eu mais evoluí?", "compare agosto com
  dezembro", "resumo do ano": as respostas usam os números registrados pela própria pessoa, inclusive no modo
  básico, sem enviar nada para fora.
- **Treino ao vivo.** A série da vez fica em destaque e cada marcação usa um único pedido pequeno, guardado no
  aparelho se faltar internet.
- **Primeiros passos.** Cadastro e configuração em etapas curtas, tudo opcional, com "Salvar e sair".
- **Celular.** Ajustes abre um índice com uma seção por vez, botões com área de toque maior e nada rola de
  lado. A conversa com o assistente acompanha a resposta desde o começo.
- **Cópias de segurança (administração).** Quatro etapas com o resultado, a data e os erros sempre na tela.

## Correções

- Calendário de constância sem cores; barra "Jornada" vazia; textos como "1 dias".
- Rolagem lateral em Notificações e em telas de 320 px.
- Hábitos contavam dias anteriores à criação de cada um.
- Pré e pós-treino ficavam em um horário fixo, mesmo com o treino em outro. Agora acompanham o treino, a não
  ser que a pessoa escolha outro horário. Horários já salvos só mudam quando a pessoa muda o do treino.
- O assistente respondia o mês atual quando a pergunta era sobre outro período.
- Diário com mais de 200 registros: os mais antigos agora aparecem em "Mostrar registros mais antigos".
- Relatórios: recordes de tempo em minutos ("27 min 30 s", e não "1650 s") e a lista com os mais recentes
  primeiro, dizendo quantos são no período.

## Menores de 18 anos

As regras da 1.0 continuam: sem IA externa, sem metas de emagrecimento, sem calorias, sem anúncios e sem
incentivo a aumentar carga. Na 1.1, a orientação para "treino leve demais" e as perguntas sobre aumentar peso
levam o adolescente ao professor, e os relatórios não comemoram aumento de carga.

## Publicação

1. Conferir a prévia e o checklist de testes manuais.
2. Criar um ponto de restauração no Neon (branch a partir da principal, com vencimento).
3. Fazer o merge do PR na `main`. A Vercel compila e publica; a etapa de migração não encontra nada novo.
4. Conferir `/api/health`, a versão em Ajustes › Sobre, entrar com código, Hoje, Treino, Alimentação,
   Assistente, Ajustes e uma conta de adolescente.
5. Acompanhar Administração › Sistema: lembretes, e-mails e erros da primeira hora.

A criptografia dos dados não muda com esta versão: continua no estado em que estiver.

## Reversão

Direta, pelo passo 2 de [`reversao.md`](reversao.md) ("Instant Rollback"). O banco não precisa de nada. O que
foi registrado na 1.1 (treinos, fichas importadas, conversas, preferências) continua aberto e editável na 1.0.
Ensaiado em 24/12/2026 em banco local com um ano de histórico, com a criptografia desligada e ligada.
