# Relatório de Impacto à Proteção de Dados Pessoais (RIPD)

**Minuta para revisão do controlador e da assessoria jurídica.** Este documento não é parecer jurídico e não declara
conformidade. Base: LGPD art. 5º, XVII, e art. 38 (inclusive dados sensíveis); ECA Digital (Lei nº 15.211/2025),
art. 16, parágrafo único (mapa de riscos e relatório de impacto para dados de crianças e adolescentes).
Situação descrita: versão 1.0, 18/12/2026.

| Campo | Valor |
|---|---|
| Controlador e encarregado | Conforme a seção 11 da Política de Privacidade |
| Elaboração | Minuta técnica gerada a partir do código; precisa de validação do controlador |
| Aprovação | _(nome, cargo, data)_ |
| Próxima revisão | Antes de liberar a IA externa ao público e a cada mudança relevante |

## 1. Por que este relatório é necessário

- O app trata **dados de saúde** (dados sensíveis, art. 5º, II, e art. 11): treinos, alimentação, sono, humor, alergias, limitações.
- Atende **adolescentes de 13 a 17 anos** (art. 14), e o ECA Digital pede mapa de riscos e relatório de impacto (art. 16, parágrafo único).
- Prevê uma **IA externa** opcional (Cloudflare Workers AI), com transferência internacional. Ela foi liberada pela administração em 18/12/2026, só para maiores de 18 anos que consentirem.

## 2. Descrição do tratamento

- **Natureza:** coleta pelo próprio titular (formulários, registros, conversas com o assistente); nenhum dado comprado ou de terceiros.
- **Escopo:** dados e retenções detalhados no [registro das operações](registro-das-operacoes.md).
- **Contexto:** público geral a partir de 13 anos. Uso pessoal, sem publicidade, sem venda de dados e sem conversa entre usuários.
- **Finalidades:** organizar a rotina de saúde, alimentação, treino e hábitos da própria pessoa. A supervisão parental e a segurança da conta são finalidades acessórias.
- **Metodologia de coleta:** só o que a pessoa informa ou registra. Para menores, a autorização do responsável é confirmada pelo e-mail dele.
- **Segurança:** medidas listadas no registro das operações, seção 3.

## 3. Necessidade e proporcionalidade

- **Minimização:**
  - não coleta localização, documento, telefone nem foto de perfil;
  - fotos de fichas são lidas no próprio aparelho;
  - para a IA externa, não vão nome, e-mail nem data de nascimento.
- **Bases legais:** dados de saúde com consentimento específico (art. 11, I), colhido no cadastro e revogável com a exclusão. A IA externa pede outro consentimento, por provedor.
- **Retenção:** prazos curtos para registros técnicos (2 a 90 dias), aplicados por uma tarefa diária.
- **Direitos do titular:** exportação completa e exclusão imediata pelo próprio app. O responsável também pode pedir a exclusão pelo painel da família.
- **Transparência:** Política de Privacidade com seção para pais e responsáveis. O adolescente vê, em Ajustes › Família, tudo o que o responsável vê e muda.

## 4. Riscos e medidas

Escala: probabilidade (P) e impacto (I) baixo, médio ou alto. O risco residual considera as medidas já em produção.

| # | Risco aos titulares | P | I | Medidas em produção | Residual |
|---|---|---|---|---|---|
| R1 | Acesso indevido a uma conta (senha vazada ou adivinhada) | Média | Alto | Scrypt, limite de tentativas, confirmação de e-mail, aparelhos conectados com desconexão, aviso de senha alterada | Médio |
| R2 | Vazamento do banco com dados de saúde | Baixa | Alto | Segredos só no servidor, TLS, criptografia em repouso do provedor, menor privilégio no painel | **Médio** (sem cifragem por campo dos dados de saúde; avaliação de 22/12/2026 no plano de ação) |
| R3 | Uma conta ver dados de outra (falha de isolamento) | Baixa | Alto | Filtro por conta no servidor; permissão conferida em cada página e ação; testes automatizados de isolamento entre contas e entre famílias e de ataques simulados | Baixo |
| R4 | IA externa: dados sensíveis enviados a terceiro e ao exterior | Média | Médio | Só para adultos, com consentimento; minimização e troca de contatos e documentos por marcadores; fotos sem metadados; nunca para menores; DPA da Cloudflare | Médio |
| R5 | Orientação nociva (dietas extremas, remédios, risco à vida) | Média | Alto | Triagem antes de qualquer IA com resposta segura (CVV 188, SAMU 192); menores sem metas de peso; validação de receitas; nada é gravado sem confirmação | Médio |
| R6 | Adolescente exposto a adulto pelo link do profissional | Baixa | Médio | Depende da permissão do responsável; o link mostra o nome, as fichas e o histórico de treinos, sem as observações pessoais do adolescente; validade e revogação; o responsável vê e revoga | Baixo |
| R7 | Supervisão parental usada para vigiar de forma invasiva | Média | Médio | O painel não mostra conteúdo pessoal; o tempo de uso é só o total do dia; o adolescente é avisado de cada mudança; canal de denúncia | Médio |
| R8 | "Responsável" falso (o adolescente informa um e-mail próprio) | Média | Médio | Conta própria de maior de idade; convites de uso único; o segundo responsável só é convidado por quem já acompanha | **Médio** (identidade declarada) |
| R9 | Links de e-mail interceptados ou reutilizados | Baixa | Médio | Links de uso único com prazo curto; registro guardado só como HMAC | Baixo |
| R10 | Notificação revelar informação de saúde na tela bloqueada | Média | Baixo | Só o texto do lembrete; resposta do suporte nunca vai ao celular | Baixo |
| R11 | Guardar dados além do necessário | Baixa | Médio | Prazos definidos e tarefa diária de limpeza | Baixo |
| R12 | Incidente sem resposta rápida nem comunicação | Média | Alto | Registro de erros, incidentes de e-mail e auditoria; [plano de incidentes](plano-de-incidentes.md) (minuta) | Médio até o plano ser aprovado e treinado |
| R13 | Transferência internacional sem instrumento adequado | Média | Médio | Prevista na Política; contratos e DPAs dos fornecedores | **A definir** na revisão (art. 33) |
| R14 | Acesso sem senha: quem controla o e-mail controla a conta; tentativa de adivinhar o código | Média | Alto | Código de 6 dígitos, 10 minutos, uso único, 5 tentativas por código; limites por e-mail (hora e dia) e por rede; códigos guardados só como HMAC; aviso no e-mail para nunca repassar o código; senha opcional e aparelhos conectados em Ajustes | Médio (depende da segurança do e-mail da pessoa) |
| R15 | Peso e altura de adolescentes sem necessidade | Média | Médio | Campos opcionais e recolhidos para menores; nunca usados em metas, comparações ou na IA; apagáveis em Ajustes | Baixo (a revisão deve decidir se o campo deve existir para menores) |
| R16 | Envio de códigos indisponível (limite diário da Brevo ou falha) impede o acesso | Média | Médio | Limite diário configurado, mensagem clara, acesso pelo Google e pela senha opcional | Médio (ver capacidade de e-mails no relatório de lançamento) |
| R17 | Conta de administrador invadida expõe dados de cadastro de todas as pessoas | Baixa | Alto | Verificação em duas etapas obrigatória com passkeys (resistentes a phishing), autenticador e códigos de recuperação; aparelho novo só com prova forte, nunca só com o e-mail; papel conferido em cada página e ação; auditoria; o painel não mostra dados de saúde | Baixo |
| R18 | Perda de dados percebida depois de 6 horas (limite de recuperação do plano gratuito do Neon) | Baixa | Alto | Migrações que só acrescentam; exclusões com confirmação; branch manual antes de mudanças arriscadas | **Médio** (reduzir exige plano pago ou cópias próprias protegidas) |

## 5. Plano de ação

| Ação | Responsável | Situação |
|---|---|---|
| Aprovar este RIPD, o registro das operações e o plano de incidentes | Controlador e assessoria jurídica | Pendente |
| Confirmar o instrumento de transferência internacional de cada fornecedor e a região de execução na Vercel (R13) | Controlador | Pendente |
| Decidir sobre a verificação mais forte da identidade do responsável (R8) | Controlador | Pendente |
| Cifragem por campo do diário, das conversas e das lembranças do assistente (R2). Avaliada em 22/12/2026: protege se só o banco vazar, mas exige uma chave própria, com cópia guardada fora da Vercel. Sem essa cópia, perder a chave apaga os dados para sempre | Controlador decide; equipe técnica implementa | Recomendada depois do lançamento |
| Rodar de novo o teste completo da IA com dados fictícios (R4, R5) | Equipe técnica e administrador | Feito em 22/12/2026: 14 de 14 etapas |
| Revisar este documento antes de liberar a IA externa e a cada mudança relevante | Encarregado | Contínuo |

## 6. Conclusão (para o controlador preencher)

_(Parecer do controlador e do encarregado sobre a aceitação dos riscos residuais, data e assinatura.)_
