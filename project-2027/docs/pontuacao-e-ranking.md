# Pontuação e ranking

Como os pontos do PROJECT 2027 são calculados, o que aparece no ranking e o que nunca aparece. O cálculo
fica em `src/lib/points/engine.ts` (regras puras) e `src/lib/data/points.ts` (leitura dos registros, gravação e
ranking). O aparelho nunca envia pontos: só recebe o resultado.

## O dia vale até 100

| Parte | Teto | Como soma |
|---|---|---|
| Treino ou descanso | 25 | Concluir o treino do dia **ou** respeitar o descanso (descanso marcado, mobilidade, ou um dia sem treino na rotina com algum registro). Um segundo treino não soma. |
| Água | 15 | 5 a cada terço da própria meta. Passar da meta não soma. |
| Refeições | 15 | 5 por refeição registrada, até três. |
| Hábitos e tarefas | 20 | 5 por hábito ou tarefa concluída no dia, até quatro. |
| Sono e check-in | 15 | 10 por registrar o sono e 5 pelo check-in, seja qual for a resposta. |
| Dia planejado | 10 | Ter algo marcado desde a véspera: refeição, compromisso ou tarefa. |

A semana soma os **cinco melhores dias**, e o mês, os vinte melhores. Dois dias de folga por semana não tiram
ninguém do lugar.

## O que não dá pontos, de propósito

- **Excesso de treino.** O descanso vale o mesmo que o treino, o segundo treino do dia não soma e, depois de
  seis dias seguidos de treino, só o descanso pontua.
- **Restrição alimentar.** O que foi comido, a quantidade e as calorias não entram, e pular refeição não soma.
- **Corpo e carga.** Peso, medidas, cargas, repetições, volume e recordes nunca contam.
- **Preencher o passado.** Um registro vale para o dia dele se foi criado no próprio dia ou até o dia seguinte.
  Dias anteriores ficam fechados.

## Total, níveis e quem já usava o app

O total é a soma dos dias mais o que a pessoa já tinha antes de os pontos existirem (`point_accounts.carried`):
ninguém começa de novo nem perde nível. Missões e medalhas continuam em Evolução › Conquistas.

## Ranking

Opcional e desligado para todo mundo até a própria pessoa entrar.

- **Só maiores de 18 anos.** A idade é conferida no servidor em cada leitura, e não só na entrada. Quem é menor
  de idade, ou não informou a data de nascimento, acompanha a própria pontuação e não vê a lista.
- **Apelido sorteado pelo app** ("Tucano da Serra 42"). Não há texto livre: não dá para expor o próprio nome
  por engano nem para ofender ou passar contato.
- **O servidor só devolve posição, apelido e total.** Nome, foto, e-mail, idade, identificador da conta e
  registros não saem dele, nem no código da página.
- **Só os dez primeiros aparecem.** Quem está abaixo vê apenas a própria posição.
- **Com menos de três participantes, a lista fica fechada**, porque daria para descobrir quem é quem.
- **Sair apaga a participação na hora.** Contas suspensas, com exclusão marcada ou que deixem de cumprir as
  regras saem na tarefa diária e já não aparecem antes disso.
- Contas de teste só se comparam entre si.

A administração pode fechar o ranking em Administração › Sistema › Funcionalidades ("Ranking de pontos"). Os
pontos de cada pessoa continuam contando.

## Dados guardados

| Tabela | O que tem |
|---|---|
| `point_accounts` | Início da contagem, pontos anteriores e último dia calculado de cada conta. |
| `point_days` | Total de pontos de cada dia (só o número). |
| `ranking_members` | Apelido e data de entrada de quem participa. |

As três são apagadas junto com a conta e fazem parte da exportação dos dados da pessoa.
