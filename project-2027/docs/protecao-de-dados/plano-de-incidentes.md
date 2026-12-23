# Plano de resposta a incidentes de segurança com dados pessoais

**Minuta para revisão do controlador e da assessoria jurídica.** Este documento não é parecer jurídico.

Base legal: LGPD art. 48 e Resolução CD/ANPD nº 15/2024 (Regulamento de Comunicação de Incidente de Segurança).
**Antes de aprovar, confira o texto vigente da resolução no site da ANPD**, porque prazos e formulário podem mudar.
Inclui também a rotina de denúncias do ECA Digital (art. 28).

## 1. Papéis

| Papel | Quem [preencher] | Faz |
|---|---|---|
| Controlador | | Decide sobre a comunicação à ANPD e aos titulares |
| Encarregado | | Coordena, registra e fala com a ANPD e com os titulares |
| Responsável técnico | | Contém, investiga e corrige |
| Assessoria jurídica | | Orienta avaliação, comunicação e autoridades |

## 2. Como um incidente chega

- **Pessoas:** central de suporte (inclusive a opção "Denúncia") e o contato do encarregado.
- **Painel administrativo:** incidentes abertos automaticamente (por exemplo, falhas de e-mail em série ou várias tentativas recusadas de entrar no painel), registro de erros (30 dias) e auditoria (1 ano): ações, consultas a dados de pessoas e tentativas recusadas, com quem, quando e em qual conta.
- **Fornecedores:** alertas da Vercel, Neon, Brevo, Cloudflare e Google; alertas de segurança do repositório.

## 3. Passo a passo

1. **Registrar na hora.** Anote data e hora de conhecimento, quem relatou, o que se sabe e as primeiras ações. O prazo de comunicação conta a partir do conhecimento.
2. **Conter.** Use o que couber:
   - **Funções:** desligar no painel (Administração › Sistema) a IA externa, o cadastro, o link do profissional ou o Google Agenda.
   - **Sessões:** revogar as de contas afetadas (painel › Usuários). Para encerrar as de todas, troque o `APP_SECRET`. Efeito colateral: os links de e-mail pendentes deixam de valer e as conexões do Google Agenda precisam ser refeitas, porque a chave que cifra os tokens vem dele. No painel, a chave do aplicativo autenticador e os códigos de recuperação deixam de valer; as passkeys continuam. Quem não tiver passkey entra com o `ADMIN_SETUP_TOKEN` e configura de novo.
   - **Acesso ao painel:** aparelho perdido ou passkey suspeita, revogue em Administração › Dispositivos (as outras sessões precisam se verificar de novo). Chave do autenticador fotografada ou compartilhada, renove em Administração › Segurança. Confira a atividade recente na mesma tela.
   - **Credenciais:** trocar as chaves expostas na Vercel (`CLOUDFLARE_API_TOKEN`, `BREVO_API_KEY`, `GOOGLE_CLIENT_SECRET`, senha do banco no Neon, `CRON_SECRET`, `E2E_OUTBOX_SECRET`) e publicar de novo. Se a `DATA_ENCRYPTION_KEY` vazar, siga [Trocar a chave de dados](../recuperacao-de-desastre.md#trocar-a-chave-de-dados): apagá-la ou substituí-la direto deixa os textos ilegíveis.
   - **Abuso por uma conta:** se o painel avisar que uma conta passou do limite diário ou que o banco está perto do limite (com 90% do espaço usado, o app já pausa os cadastros e reduz o limite diário de cada conta), rode no SQL Editor da Neon `select user_id, date, count from action_quota order by date desc, count desc limit 20;`. Abra a conta em `/admin/usuarios/` seguido do `user_id` e suspenda. Se forem muitas contas novas, desligue "Novos cadastros" em Administração › Sistema.
   - **Versão:** voltar para a versão anterior na Vercel ("Instant Rollback") se a causa for uma publicação.
   - **Evidências:** preserve registros e cópias antes de apagar qualquer coisa. Os registros do app têm prazo e somem sozinhos: defina `RETENTION_HOLD_UNTIL=AAAA-MM-DD` na Vercel e publique de novo. Até essa data, a limpeza diária não apaga erros, execuções agendadas, envios de e-mail nem a auditoria do painel. Crie também um snapshot do banco no Neon. Terminada a apuração, remova a variável e o snapshot.
3. **Avaliar o risco.** Pela Resolução nº 15/2024, o incidente tende a ser de **risco ou dano relevante** quando pode afetar de forma significativa os direitos dos titulares e envolve ao menos um destes:
   - dados sensíveis;
   - dados de crianças, adolescentes ou idosos;
   - dados financeiros ou de autenticação;
   - dados protegidos por sigilo;
   - tratamento em larga escala.

   **No PROJECT 2027, quase todo incidente com dados pessoais deve ser tratado como relevante**, porque o app trata dados de saúde e de adolescentes.
4. **Comunicar, se relevante:**
   - **à ANPD**, pelo formulário oficial, em até **3 dias úteis** do conhecimento;
   - **aos titulares**, no mesmo prazo, por e-mail e com aviso no app, em linguagem simples. Para adolescentes, avise também o responsável vinculado.

   Conteúdo mínimo (LGPD art. 48, § 1º): natureza dos dados afetados; titulares envolvidos; medidas técnicas e de segurança usadas; riscos; motivo da demora, se houver; medidas tomadas para reverter ou mitigar.

   **[revisar]** Para agentes de pequeno porte (Resolução CD/ANPD nº 2/2022), o regulamento conta esses prazos em dobro. O benefício pode não valer para tratamento de alto risco, como dados de saúde de adolescentes: até a assessoria jurídica confirmar o enquadramento, trabalhe com 3 dias úteis.
5. **Corrigir e recuperar.** Elimine a causa; se preciso, restaure dados pelo histórico do Neon (6 horas no plano gratuito) ou pela cópia do banco ([guia de recuperação](../recuperacao-de-desastre.md)); confirme que o app voltou ao normal.
6. **Guardar o registro por pelo menos 5 anos**, inclusive dos incidentes não comunicados, com a justificativa da avaliação.
7. **Revisar.** Registre as lições aprendidas e atualize o RIPD e este plano.

## 4. Modelo de registro

| Campo | Preencher |
|---|---|
| Data e hora do incidente (estimada) e do conhecimento | |
| Como foi descoberto | |
| Dados e titulares afetados (quantidade aproximada; há adolescentes? dados de saúde?) | |
| Causa provável | |
| Medidas de contenção e correção (com horários) | |
| Avaliação de risco relevante (sim/não e por quê) | |
| Comunicação à ANPD (data e protocolo) | |
| Comunicação aos titulares e responsáveis (data e meio) | |
| Encerramento e lições aprendidas | |

## 5. Denúncias de violação de direitos de crianças e adolescentes (ECA Digital, art. 28)

1. As denúncias chegam pela central de suporte (opção "Denúncia") e aparecem primeiro na fila do painel. Responda em até 1 dia útil **[revisar prazo]**.
2. Preserve o que foi relatado, sem compartilhar com quem não precisa. Em caso de risco imediato, oriente a procurar ajuda (SAMU 192, polícia 190, Disque 100).
3. Se houver indício de crime ou de violação grave, comunique às autoridades competentes, como pede o parágrafo único do art. 28, conforme regulamento.
   - Exemplos: Polícia Federal, Ministério Público, Conselho Tutelar.
   - **[revisar]** Quem fará a comunicação e por qual canal.
4. Se envolver um link de profissional, revogue o link na hora.
5. Se envolver o painel da família (por exemplo, supervisão abusiva), avalie com a assessoria jurídica suspender a conta do responsável em Administração › Usuários: ela perde o acesso na hora, e a exclusão que tiver pedido é cancelada. Avise o adolescente de forma adequada à idade.
6. Registre a denúncia e o encaminhamento.

Ponto de atenção: o app **não tem conversa entre usuários nem conteúdo publicado por terceiros**, o que reduz os casos possíveis. Ainda assim, o canal precisa ser acompanhado.
