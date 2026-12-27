# Supervisão parental (painel da família)

Documento técnico do PROJECT 2027 sobre o painel da família: como funciona, o que guarda, o que o
responsável vê e não vê e como cada parte se relaciona com a LGPD (Lei nº 13.709/2018) e o
Estatuto Digital da Criança e do Adolescente (ECA Digital, Lei nº 15.211/2025, em vigor desde
17/03/2026). Texto da lei conferido no site do Planalto em 18/12/2026.

**Este documento não é parecer jurídico.** Ele descreve o que foi implementado e aponta as
interpretações que dependem de revisão por profissional habilitado. Não declara conformidade
integral com nenhuma lei.

## Como funciona

1. **Cadastro do adolescente (13 a 17 anos):** exige o e-mail do responsável e a declaração de
   ciência. O responsável recebe um link para autorizar; se recusar, a conta e os dados são
   excluídos na hora (como antes).
2. **Conta própria do responsável:** depois de autorizar, a tela oferece "Criar meu acesso ao
   painel". O adolescente também pode enviar o convite em Ajustes › Família. O link vai só para o
   e-mail informado no cadastro, vale 7 dias e uma única vez. Quem abre cria a conta (nome, data
   de nascimento, senha e aceite dos termos) ou, se já tem conta com esse e-mail, entra e vincula.
3. **Regras do vínculo:** o e-mail da conta precisa ser o do convite; o responsável precisa ter
   18 anos ou mais; a conta do adolescente não pode ser a do responsável; no máximo 2
   responsáveis por adolescente; trocar o e-mail do responsável invalida convites anteriores.
   O segundo responsável só pode ser convidado, pelo painel, por quem já acompanha (o
   adolescente é avisado); esse convite deixa de valer se ninguém mais estiver vinculado.
4. **Fim da supervisão:** o responsável pode deixar de acompanhar a qualquer momento; aos 18 anos
   do adolescente, o vínculo deixa de valer na hora (o painel não alcança mais a conta) e a
   tarefa diária o encerra. Um pedido de exclusão pendente perde efeito nessa data.

## O que o responsável pode fazer

| Função | Detalhe |
|---|---|
| Permissões | Compartilhar com profissionais, Google Agenda e testes/cupons (hoje travados para todos: o Premium é só uma vitrine). Começam desligadas para menores (padrão protetivo). Desligar vale na hora: links de profissionais revogados e Google desconectado. |
| Revogar | Cada link de profissional ou todos; desconectar o Google Agenda. |
| Tempo de uso | Total de minutos por dia nos últimos 7 dias e um aviso diário opcional (15 min a 10 h). O aviso não bloqueia o app. |
| Exclusão | Pedido com a palavra EXCLUIR e a senha do responsável; acontece 7 dias depois (tarefa diária). O adolescente é avisado (com notificação no celular) e pode baixar os dados; o responsável pode cancelar. Quem pediu não deixa de acompanhar nem exclui a própria conta antes de cancelar. Se a administração suspender ou excluir a conta de quem pediu, o pedido é cancelado e o adolescente é avisado. |
| Histórico | Últimas ações da supervisão (vínculo, permissões, revogações, exclusão), com quem fez. |
| Própria conta | Trocar a senha, sair de todos os aparelhos, baixar os próprios dados, excluir a conta de responsável (com a senha), passar a usar o app também. |

**Não mostra:** conversas com o assistente, diário, refeições, treinos, sono, peso, anotações,
lembretes, e-mail ou data de nascimento do adolescente (só primeiro nome e idade).

## O que o adolescente vê

- Aviso "Supervisão da família ativa" no app enquanto houver responsável vinculado.
- Ajustes › Família: quem acompanha (nome e e-mail mascarado), as permissões aplicadas agora, o
  que o responsável vê e não vê, o tempo de uso de hoje e o histórico.
- Uma notificação para cada mudança feita no painel; aviso no topo do app se houver exclusão
  pedida.
- Caminho para relatar desconforto ou abuso: Ajuda › Falar com a equipe (opção Denúncia).

## Proteções fixas para menores (não dependem do responsável)

- Assistente sempre no modo básico (sem IA externa).
- Sem metas de emagrecimento, contagem de calorias, jejum ou dietas restritivas; pedidos de
  risco recebem resposta segura com encaminhamento (CVV 188, SAMU 192, profissionais).
- Programa de convites (indicações) desligado: sem código próprio e sem recompensa para quem
  convidou um menor.
- Sem anúncios, sem perfil para publicidade, sem conversa entre usuários.

## Dados e prazos

| Tabela | Conteúdo | Prazo |
|---|---|---|
| `guardian_links` | Vínculo (adolescente, responsável, situação, datas) | Enquanto as contas existirem |
| `teen_controls` | Permissões e aviso de tempo | Enquanto a conta existir |
| `family_events` | Histórico da supervisão | 1 ano |
| `usage_minutes` | Minutos de uso por dia (só menores) | 90 dias |
| `users.kind`, `deletion_scheduled_for`, `deletion_requested_by` | Tipo de conta e exclusão agendada | Enquanto a conta existir |

Migração `0022_supervisao_familia.sql`: só cria tabelas e colunas (nada é apagado ou alterado
nas contas existentes). A exportação (Ajustes › Seus dados) inclui a seção `family`.

## Segurança e isolamento

- Toda ação do painel passa por `guardianLink(responsável, vínculo)`, que só encontra o vínculo
  do próprio responsável, ativo e de um menor. Sem isso, nada é lido nem alterado.
- Testes de integração (`tests/integration/familia.test.ts`) cobrem: fluxo completo, convite
  reutilizado, vencido, de outro e-mail e de responsável menor; limite de 2 responsáveis;
  bloqueios sem permissão (link de profissional, Google na ida e na volta, teste e cupom);
  desligar revoga e desconecta; isolamento entre famílias em todas as ações; o painel sem dados
  pessoais; exclusão agendada, cancelada e executada, sempre com a senha do responsável; responsável
  suspenso; maioridade; tempo de uso; exportação.
- Teste ponta a ponta (`tests/e2e/familia.spec.ts`) com dois aparelhos (adolescente e
  responsável), inclusive no app publicado, excluindo as contas de teste no fim.

## Mapeamento para a legislação (sem declarar conformidade)

| Dispositivo | O que o app faz | Observação |
|---|---|---|
| ECA Digital art. 7º (padrão mais protetivo) | Permissões que compartilham dados ou envolvem dinheiro começam desligadas; IA externa e convites sempre desligados para menores. | — |
| Art. 16 (informação a pais, independente de compra) | Política de Privacidade pública com seção para pais e responsáveis; e-mails de autorização e convite explicam o que o painel faz. | O parágrafo único pede mapa de riscos e relatório de impacto: há uma [minuta](protecao-de-dados/ripd.md), **pendente de aprovação**. |
| Art. 17, I e II (ferramentas e informação) | Painel da família e informações na Política e nos e-mails. | Regulamento da autoridade (§ 1º) ainda pode trazer padrões mínimos. |
| Art. 17, III (aviso visível de supervisão) | Aviso "Supervisão da família ativa" no app e Ajustes › Família com o que foi aplicado. | — |
| Art. 17, IV e § 4º, IV (limitar e monitorar o tempo) | Minutos por dia para o responsável e o adolescente; aviso diário configurável. | O "limite" é um **aviso que não bloqueia**, por respeito à autonomia. Se a revisão entender que é preciso bloquear, é uma mudança a decidir. |
| Art. 17, § 4º, II (recursos que estendem o uso) | Lembretes com limite diário e horário silencioso; gamificação conta dias de cuidado (não tempo de tela). | Avaliar na revisão se sequências e lembretes devem vir mais limitados para menores. |
| Art. 17, § 4º, V (recomendações personalizadas) | Sugestões de treino e refeição baseadas no perfil informado. | Avaliar se exigem opção de desativação. |
| Art. 17, § 4º, VI (geolocalização) | O app não coleta localização; fotos enviadas sem metadados. | — |
| Art. 17, § 4º, VIII e IX (IA e apoio emocional) | IA externa desligada para menores; respostas de risco com CVV e SAMU. | — |
| Art. 18, I a VI | Ver e gerenciar permissões e privacidade; restringir compras; ver quem tem acesso (links de profissionais; não há conversa entre usuários); tempo total de uso; ligar e desligar salvaguardas; tudo em português. | — |
| Art. 18, § 1º e § 2º (sem incentivar desligar, sem padrões enganosos) | Textos neutros; nada pré-marcado; desligar é imediato. | — |
| Art. 22 e 26 (publicidade e perfilamento) | Sem anúncios e sem perfil para publicidade. | — |
| Art. 24 (contas até 16 anos vinculadas a um responsável) | Autorização por e-mail obrigatória; vínculo a uma conta de responsável oferecido, não obrigatório. Sem responsável vinculado, o adolescente não consegue reduzir as proteções (como pede o § 5º). | O artigo está no capítulo "Das redes sociais" e o app não é rede social, mas o caput fala em produtos "direcionados a crianças e adolescentes ou de acesso provável". **Decisão jurídica pendente:** se aplicar, o vínculo passa a ser obrigatório para 13 a 16 anos (com prazo para as contas existentes). |
| Art. 28 (canal de notificação de violações) | Central de suporte com a opção "Denúncia". | O parágrafo único (ofício às autoridades) depende de processo interno. |
| Art. 37, parágrafo único (sem vigilância massiva) | O painel não mostra conteúdo pessoal; o tempo de uso é só o total do dia. | — |
| Art. 39 (modulação por porte e funcionalidades) | — | Avaliar com a revisão jurídica. |
| LGPD art. 14 (melhor interesse; informação clara) | Regras próprias para menores, textos simples, autorização do responsável. | — |
| LGPD art. 18 (direitos) | Exportação e exclusão pelo próprio adolescente; exclusão também pelo responsável. | — |
| LGPD art. 41 (encarregado) | `PRIVACY_CONTROLLER` e `PRIVACY_CONTACT` configuradas na Vercel (produção) e exibidas na seção 11 da Política. | — |

## Riscos que continuam

- A identidade e a idade do responsável são **declaradas**, conferidas só pelo controle do e-mail
  informado pelo adolescente. Um adolescente pode informar um e-mail próprio. Verificação mais
  forte (documento, pagamento simbólico, serviço de terceiros) teria custo e coleta adicional de
  dados; fica como decisão.
- Se o responsável não responder ao pedido de autorização, a conta continua funcionando com todos os
  compartilhamentos desligados. Definir um prazo depois do qual a conta é limitada ou excluída é
  decisão do controlador, com a assessoria jurídica.
- A idade do adolescente é a informada no cadastro (corrigível só pelo suporte).
- O aviso de tempo não bloqueia o uso.
