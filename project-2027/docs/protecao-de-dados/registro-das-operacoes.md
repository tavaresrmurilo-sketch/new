# Registro das operações de tratamento de dados pessoais (LGPD art. 37)

**Minuta para revisão do controlador e da assessoria jurídica.** Este documento não é parecer jurídico.
Ele foi montado a partir do que o código do NEXVITA (anteriormente PROJECT 2027) faz na versão 1.3. Os pontos
marcados com **[revisar]** dependem de decisão do controlador.

| Campo | Valor |
|---|---|
| Controlador | Conforme a seção 12 da Política de Privacidade (variável `PRIVACY_CONTROLLER`) |
| Encarregado | Conforme a seção 12 da Política de Privacidade (variável `PRIVACY_CONTACT`) |
| Produto | NEXVITA (https://project-2027-app.vercel.app), app web/PWA de saúde, alimentação, atividade física e hábitos |
| Público | Pessoas a partir de 13 anos; de 13 a 17 anos, com autorização do responsável |
| Revisão | A cada mudança relevante do app e, no mínimo, uma vez por ano |

## 1. Operações

| # | Operação | Titulares | Dados | Finalidade | Base legal (sugestão) [revisar] | Retenção |
|---|---|---|---|---|---|---|
| 1 | Cadastro e acesso | Usuários; responsáveis | E-mail, data de nascimento, nome (inicial vem do e-mail; editável), aceites e datas; código de acesso por e-mail (só HMAC, 10 minutos, uso único); senha opcional (só hash scrypt); login Google (identificador e e-mail) | Criar e proteger a conta, adequar o app à idade | Execução de contrato (art. 7º, V); para menores, art. 14 com autorização do responsável | Enquanto a conta existir; códigos, apagados 1 dia depois; cadastros não confirmados, 7 dias |
| 2 | Segurança e antiabuso | Usuários e visitantes | IP e e-mail transformados em códigos irreversíveis (HMAC), aparelho e navegador das sessões; dos administradores, também passkeys (chave pública, nome do aparelho e datas; nunca biometria) | Limitar tentativas, evitar contas em massa, conter abusos (inclusive a contagem de alterações por dia, só o número), mostrar aparelhos conectados | Legítimo interesse e prevenção à fraude (art. 7º, IX; art. 11, II, "g") | Tentativas, 2 dias; sessões, 30 dias sem uso (no máximo 180 dias); contagem de alterações, só a do último dia de uso; passkeys revogadas, 1 ano |
| 3 | Perfil e rotina | Usuários | **Peso e altura (opcionais)**; objetivos, nível, local e dias de treino, horários, preferências e restrições alimentares, **alergias e limitações físicas** (todos opcionais, informados quando a pessoa quiser) | Personalizar treinos, refeições, lembretes e assistente; peso de adultos sugere a meta de água (menores: nunca usado em metas) | Consentimento específico para dados de saúde (art. 11, I), colhido no cadastro | Enquanto a conta existir (apagáveis em Ajustes) |
| 4 | Registros de saúde e bem-estar | Usuários | Treinos, séries, cargas, refeições, diário alimentar, sono, hidratação, check-ins (energia, dor, humor, estresse), hábitos, metas e diário | Funções principais do app, relatórios e conquistas | Consentimento específico (art. 11, I) | Enquanto a conta existir |
| 5 | Assistente (modo básico) | Usuários | Mensagens, memórias confirmadas pela pessoa | Responder com os dados do próprio app | Consentimento específico (art. 11, I) | Conversas enquanto a conta existir (a pessoa pode apagar); memórias até 30 frases, apagáveis |
| 6 | Assistente com IA externa (liberada pela administração em 18/12/2026, só para maiores de 18 anos) | Adultos que consentirem | Mensagens e dados do app ligados ao pedido, faixa etária; sem nome, e-mail nem data de nascimento; contatos e documentos trocados por marcadores; fotos sem metadados. Eventos do Google Agenda só com autorização à parte (título, horário e local do período perguntado) | Respostas, receitas, leitura de ficha e de foto | Consentimento específico do adulto, por provedor (art. 11, I) | Na Cloudflare: segundo ela, sem retenção após a resposta. No app: consumo só em números por 90 dias; diagnósticos com dados fictícios por 90 dias |
| 7 | Notificações | Usuários | Inscrição de push do aparelho, texto dos lembretes, central de notificações | Lembretes e avisos | Execução de contrato e permissão do navegador | Central, 90 dias; registro de envios, 7 dias |
| 8 | E-mails transacionais | Usuários e responsáveis | E-mail, primeiro nome, link de uso único | Confirmar e-mail, nova senha, autorização do responsável, convite do painel | Execução de contrato; art. 14 para o responsável | Links, 1 dia depois de usados ou vencidos; registro (destinatário em HMAC), 90 dias |
| 9 | Google Agenda (opcional; menores só com permissão do responsável) | Usuários | E-mail da conta conectada e tokens cifrados (AES-256-GCM); eventos lidos na hora e não armazenados (título, data, horário, local e link); compromissos que a pessoa escolhe enviar | Mostrar e enviar compromissos | Consentimento (art. 7º, I); para a IA externa, consentimento à parte | Até desconectar ou excluir a conta (o acesso é revogado no Google). Um evento citado pelo assistente fica na conversa até a pessoa apagá-la |
| 10 | Link do profissional (menores só com permissão do responsável) | Usuários; profissional convidado | Fichas e histórico de treinos; rótulo do link | Permitir que o instrutor veja e ajuste as fichas | Consentimento do titular (art. 11, I) | Até a validade (7, 30 ou 90 dias) ou a revogação |
| 11 | Painel da família | Adolescentes e responsáveis | Vínculo, permissões, total de minutos de uso por dia, histórico da supervisão, pedido de exclusão | Supervisão parental (ECA Digital, arts. 17 e 18) | Cumprimento de obrigação legal (art. 7º, II) e melhor interesse (art. 14) [revisar] | Minutos de uso, 90 dias; histórico, 1 ano; vínculos e permissões enquanto as contas existirem |
| 12 | Convites (indicações; desligados para menores) | Usuários adultos | Código, vínculo entre quem convidou e quem entrou, código irreversível da rede | Programa de convites e antifraude | Legítimo interesse (art. 7º, IX) | Enquanto a conta existir |
| 13 | Suporte | Usuários | Mensagens, área do app e, se permitido, tipo de aparelho e navegador | Atender e responder | Execução de contrato; exercício de direitos | Até 1 ano depois de resolvida |
| 14 | Métricas e operação | Usuários; visitantes (anônimos) | Dias de uso, funcionalidades usadas, erros do servidor, auditoria do painel (ações, consultas a dados de pessoas e tentativas recusadas); visitas à página inicial só em totais por dia, sem IP | Operar, corrigir falhas e medir uso | Legítimo interesse (art. 7º, IX) | Métricas, 400 dias; erros, 30 dias; auditoria, 1 ano. Erros, envios de e-mail e auditoria podem ficar mais tempo durante a apuração de um incidente (`RETENTION_HOLD_UNTIL`) |
| 15 | Plano (sem cobrança) | Usuários | Plano, testes gratuitos, cupons (sem dados de pagamento) | Benefícios do plano | Execução de contrato | Enquanto a conta existir |
| 16 | Exportação e exclusão | Usuários e responsáveis | Todos os dados da conta | Direitos do titular (art. 18) | Cumprimento de obrigação legal (art. 7º, II) | Exportação gerada na hora; exclusão imediata no app, ou em 7 dias quando pedida pelo responsável (as cópias de segurança seguem a operação 18) |
| 17 | Código de barras e relatórios | Usuários | Só o código de barras vai ao Open Food Facts; relatórios PDF montados na hora | Identificar produtos e gerar relatórios | Execução de contrato | Cache de produtos sem dados pessoais (até 120 dias); PDF não é guardado |
| 18 | Cópias de segurança do banco | Todos | Todos os dados do app, em um arquivo cifrado criado pelo administrador e guardado fora do servidor. Não leva sessões, códigos, links de uso único, tentativas de acesso nem registros de erro | Recuperar o app em caso de perda da infraestrutura | Segurança e prevenção (art. 46); legítimo interesse (art. 7º, IX); para dados de saúde, art. 11, II, "g" [revisar] | Cada cópia, no máximo 30 dias. Quem guarda é o administrador, que apaga as antigas |
| 19 | Pontos e ranking (o ranking só tem quem escolheu participar e é maior de 18 anos) | Usuários; no ranking, adultos participantes | Total de pontos de cada dia, calculado no servidor pelos registros da própria pessoa; de quem participa, apelido sorteado pelo app e data de entrada. As outras pessoas veem só posição, apelido e total | Mostrar a constância e, para quem quiser, comparar com outras pessoas | Pontos: execução de contrato (art. 7º, V). Ranking: consentimento (art. 7º, I), retirado ao sair [revisar] | Pontos: enquanto a conta existir. Ranking: até a pessoa sair, com exclusão imediata |

## 2. Operadores e outros destinatários

| Fornecedor | Papel | Dados | Local (a confirmar nos contratos) | Garantias [revisar] |
|---|---|---|---|---|
| Vercel | Hospedagem e execução do app | Todos os dados em trânsito pelo servidor | Região das funções definida no projeto (padrão da Vercel: EUA) | Termos e DPA da Vercel |
| Neon | Banco de dados PostgreSQL | Todos os dados armazenados | AWS `sa-east-1` (São Paulo) | Termos e DPA da Neon |
| Brevo | Envio de e-mails | E-mail, primeiro nome, links | União Europeia (França) | Termos e DPA da Brevo |
| Cloudflare (Workers AI) | IA externa (só maiores de 18 anos que consentirem) | Ver operação 6 | Rede global | DPA da Cloudflare (revisão informada como concluída pelo proprietário em 18/12/2026) |
| Google | Login e Google Agenda (opcionais) | Identificador, nome e e-mail no login; compromissos enviados pela pessoa | EUA e outros | Termos das APIs do Google e política de uso limitado |
| Apple, Google e Mozilla (push) | Entrega de notificações | Texto do lembrete e endereço de push | Vários | Termos dos serviços de push |
| cron-job.org | Agendador | Nenhum dado pessoal (só chama o endereço do app) | Alemanha | — |
| Open Food Facts | Base pública de produtos | Só o código de barras | França | — |

**Transferência internacional (art. 33):** acontece com Vercel, Brevo, Google, serviços de push e, quando ligada,
Cloudflare. Está prevista na Política de Privacidade. **[revisar]** O instrumento de cada fornecedor (cláusulas-padrão
da ANPD, Resolução CD/ANPD nº 19/2024, ou outro previsto no art. 33) e a região de execução na Vercel.

## 3. Medidas de segurança (art. 46)

- Senhas com scrypt. Tokens do Google cifrados com AES-256-GCM. E-mails e IPs de controle guardados só como HMAC.
- Dados mais pessoais cifrados no banco com AES-256-GCM quando `DATA_ENCRYPTION=ativa`, com chave fora do banco: diário, conversas e lembranças do assistente, peso, altura, sono, respostas do check-in, alergias, limitações, anotações de saúde, metas, tarefas, compromissos, avisos, suporte, e-mail do responsável e e-mails das contas Google vinculadas. Os mais delicados (diário, conversas, saúde e suporte) usam uma chave por pessoa. A situação aparece em Administração › Cópias.
- Sem essa segunda camada: nome, e-mail de acesso, data de nascimento, datas dos registros, números de treino e de alimentação e nomes de alimentos e fichas. O app pesquisa, soma e ordena por eles. A data de nascimento fica assim de propósito: as proteções de menores dependem dela em cada pedido, e uma falha ao abri-la poderia tirar a proteção de um adolescente.
- Cópias cifradas das chaves e do banco, conferidas depois de guardadas, e procedimento de recuperação ensaiado ([guia](../recuperacao-de-desastre.md)).
- Sessões no banco, cookie `httpOnly`, `secure` e `SameSite=Lax`. Lista de aparelhos com desconexão. Duração de 30 dias sem uso e 180 dias no máximo. Criar ou trocar a senha, excluir a conta e pedir a exclusão da conta do adolescente exigem prova de identidade.
- Todo acesso a dados filtrado pela conta logada no servidor; isolamento entre contas e entre famílias coberto por testes automatizados.
- Painel administrativo com papel conferido no servidor, verificação em duas etapas (passkeys, autenticador e códigos de recuperação) e auditoria das ações, das consultas a dados de pessoas e das tentativas recusadas; várias tentativas recusadas avisam os administradores. Não mostra dados de saúde.
- Cabeçalhos de segurança: CSP com nonce, HSTS, `X-Frame-Options: DENY` e outros. Limites contra abuso em cadastro, login, suporte, cupons, convites e no total de alterações por conta.
- Segredos só em variáveis de ambiente. Dependências de produção sem vulnerabilidades conhecidas na última verificação.
- Retenção aplicada por uma tarefa diária, que apaga o que passou do prazo.
