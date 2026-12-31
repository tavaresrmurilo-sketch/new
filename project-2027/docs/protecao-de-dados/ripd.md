# Relatório de Impacto à Proteção de Dados Pessoais (RIPD)

**Minuta para revisão do controlador e da assessoria jurídica.** Este documento não é parecer jurídico e não declara
conformidade. Base: LGPD art. 5º, XVII, e art. 38 (inclusive dados sensíveis); ECA Digital (Lei nº 15.211/2025),
art. 16, parágrafo único (mapa de riscos e relatório de impacto para dados de crianças e adolescentes).
Situação descrita: 22/12/2026.

| Campo | Valor |
|---|---|
| Controlador e encarregado | Conforme a seção 12 da Política de Privacidade |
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
- **Metodologia de coleta:** só o que a pessoa informa ou registra. Para menores, a autorização do responsável é confirmada pelo e-mail dele, em uma página que lista os dados de saúde guardados.
- **Segurança:** medidas listadas no registro das operações, seção 3.

## 3. Necessidade e proporcionalidade

- **Minimização:**
  - não coleta localização, documento, telefone nem foto de perfil;
  - fotos de fichas são lidas no próprio aparelho;
  - para a IA externa, não vão nome, e-mail nem data de nascimento.
- **Bases legais:** dados de saúde com consentimento específico (art. 11, I), colhido no cadastro e revogável com a exclusão. A IA externa pede outro consentimento, por provedor.
- **Retenção:** prazos curtos para registros técnicos (2 a 90 dias), aplicados por uma tarefa diária. Cópias de segurança cifradas ficam no máximo 30 dias.
- **Direitos do titular:** exportação completa e exclusão imediata pelo próprio app. O responsável também pode pedir a exclusão pelo painel da família.
- **Transparência:** Política de Privacidade com seção para pais e responsáveis. O adolescente vê, em Ajustes › Família, tudo o que o responsável vê e muda.

## 4. Riscos e medidas

Escala: probabilidade (P) e impacto (I) baixo, médio ou alto. O risco residual considera as medidas já em produção.

| # | Risco aos titulares | P | I | Medidas em produção | Residual |
|---|---|---|---|---|---|
| R1 | Acesso indevido a uma conta (senha vazada ou adivinhada, aparelho deixado aberto) | Média | Alto | Scrypt e recusa das senhas mais comuns; limite de tentativas contado antes de conferir; prova do e-mail desliga acessos criados por outra pessoa; aparelhos conectados com desconexão e prazo máximo; senha, código ou login recente para trocar a senha e excluir a conta; aviso de senha alterada | Médio |
| R2 | Vazamento do banco com dados de saúde | Baixa | Alto | Segredos só no servidor, TLS, criptografia em repouso do provedor, menor privilégio no painel; diário, conversas, peso, altura, sono, check-ins, anotações de saúde, e-mail do responsável e outros dados pessoais com cifragem própria (AES-256-GCM), com chave fora do banco, quando ativada | **Médio** (nome, e-mail de acesso, data de nascimento, datas, números de treino e de alimentação e nomes de alimentos e fichas não têm a segunda camada, porque o app precisa pesquisar, somar, ordenar e aplicar as regras de idade) |
| R3 | Uma conta ver dados de outra (falha de isolamento) | Baixa | Alto | Filtro por conta no servidor; permissão conferida em cada página e ação; testes automatizados de isolamento entre contas e entre famílias e de ataques simulados | Baixo |
| R4 | IA externa: dados sensíveis enviados a terceiro e ao exterior | Média | Médio | Só para adultos, com consentimento; minimização e troca de contatos e documentos por marcadores; fotos sem metadados; nunca para menores; DPA da Cloudflare | Médio |
| R5 | Orientação nociva (dietas extremas, remédios, risco à vida) | Média | Alto | Triagem antes de qualquer IA com resposta segura (CVV 188, SAMU 192); menores sem metas de peso; validação de receitas; nada é gravado sem confirmação | Médio |
| R6 | Adolescente exposto a adulto pelo link do profissional | Baixa | Médio | Depende da permissão do responsável; o link mostra o nome, as fichas e o histórico de treinos, sem as observações pessoais do adolescente; validade e revogação; o responsável vê e revoga | Baixo |
| R7 | Supervisão parental usada para vigiar de forma invasiva | Média | Médio | O painel não mostra conteúdo pessoal; o tempo de uso é só o total do dia; o adolescente é avisado de cada mudança; canal de denúncia; suspender a conta do responsável cancela a exclusão que ele tiver pedido | Médio |
| R8 | "Responsável" falso (o adolescente informa um e-mail próprio) | Média | Médio | Conta própria de maior de idade; convites de uso único; o segundo responsável só é convidado por quem já acompanha | **Médio** (identidade declarada) |
| R9 | Links de e-mail interceptados ou reutilizados | Baixa | Médio | Links de uso único com prazo curto; registro guardado só como HMAC | Baixo |
| R10 | Notificação revelar informação de saúde na tela bloqueada | Média | Baixo | Só o texto do lembrete; resposta do suporte nunca vai ao celular | Baixo |
| R11 | Guardar dados além do necessário | Baixa | Médio | Prazos definidos e tarefa diária de limpeza | Baixo |
| R12 | Incidente sem resposta rápida nem comunicação | Média | Alto | Registro de erros, incidentes automáticos (inclusive tentativas de entrar no painel) e auditoria de ações e consultas, que pode ser preservada durante uma apuração; [plano de incidentes](plano-de-incidentes.md) (minuta) | Médio até o plano ser aprovado e treinado |
| R13 | Transferência internacional sem instrumento adequado | Média | Médio | Prevista na Política; contratos e DPAs dos fornecedores | **A definir** na revisão (art. 33) |
| R14 | Acesso sem senha: quem controla o e-mail controla a conta; tentativa de adivinhar o código | Média | Alto | Código de 6 dígitos, 10 minutos, uso único, 5 tentativas por código; limites por e-mail (hora e dia) e por rede; códigos guardados só como HMAC; aviso no e-mail para nunca repassar o código; senha opcional e aparelhos conectados em Ajustes | Médio (depende da segurança do e-mail da pessoa) |
| R15 | Peso e altura de adolescentes sem necessidade | Média | Médio | Campos opcionais e recolhidos para menores; nunca usados em metas, comparações ou na IA; apagáveis em Ajustes | Baixo (a revisão deve decidir se o campo deve existir para menores) |
| R16 | Envio de códigos indisponível (limite diário da Brevo ou falha) impede o acesso | Média | Médio | Limite diário com uma parte reservada a quem já tem conta, mensagem clara, acesso pelo Google e pela senha opcional | Médio (ver capacidade de e-mails no relatório de lançamento) |
| R17 | Conta de administrador invadida expõe dados de cadastro de todas as pessoas | Baixa | Alto | Verificação em duas etapas obrigatória com passkeys (resistentes a phishing), autenticador e códigos de recuperação; aparelho novo só com prova forte, nunca só com o e-mail; papel conferido em cada página e ação; auditoria das ações, das consultas e das tentativas recusadas, com aviso aos administradores; o painel não mostra dados de saúde | Baixo |
| R18 | Perda de dados percebida depois de 6 horas (limite de recuperação do plano gratuito do Neon) | Baixa | Alto | Migrações que só acrescentam; exclusões com confirmação; cópia cifrada do banco criada pelo administrador, com aviso no painel depois de 7 dias | Baixo se a rotina de cópias for seguida (perde-se o que veio depois da última) |
| R19 | Perda da chave que abre os dados cifrados | Baixa | Alto | A cifragem só é ligada depois de o painel conferir a cópia da chave; cópia cifrada com senha própria; a troca de chave mantém a anterior até nada depender dela | Baixo, se a cópia e a senha estiverem guardadas em lugares separados |
| R20 | Cópia do banco guardada fora do servidor cair em mãos erradas | Baixa | Alto | Arquivo inteiro cifrado com AES-256-GCM; a chave fica em outra cópia, protegida por senha; só um administrador com verificação recente cria a cópia, e a criação fica na auditoria; prazo de 30 dias | Baixo |
| R21 | Restaurar uma cópia traz de volta contas já excluídas | Baixa | Médio | Procedimento para refazer as exclusões ([guia](../recuperacao-de-desastre.md)); cópias semanais e no máximo 30 dias de guarda | Médio (depende do procedimento) |
| R22 | Ranking revelar quem é a pessoa, expor adolescentes ou estimular excessos | Baixa | Médio | Participação por escolha própria, só para maiores de 18 anos, com a idade conferida em cada leitura; apelido sorteado, sem texto livre; só posição, apelido e total saem do servidor; lista fechada com menos de três pessoas; pontos por organização e constância, com teto diário, em que descansar vale o mesmo que treinar e comida, peso e carga não contam | Baixo |
| R23 | Eventos do Google Agenda chegarem ao provedor de IA sem a pessoa saber | Baixa | Médio | Autorização própria, desligada por padrão e retirada na hora; vale só para o provedor informado e nunca para um que possa treinar com o conteúdo; respostas que citaram eventos ficam fora do histórico enviado; descrito na seção 6 da política | Baixo |

## 5. Plano de ação

| Ação | Responsável | Situação |
|---|---|---|
| Aprovar este RIPD, o registro das operações e o plano de incidentes | Controlador e assessoria jurídica | Pendente |
| Confirmar o instrumento de transferência internacional de cada fornecedor e a região de execução na Vercel (R13) | Controlador | Pendente |
| Decidir sobre a verificação mais forte da identidade do responsável (R8) | Controlador | Pendente |
| Cifragem por campo dos dados pessoais (R2, R19) | Equipe técnica; administrador guarda e confere a cópia da chave | Pronta. A ativação depende da cópia da chave conferida; a situação aparece em Administração › Cópias |
| Criar e conferir uma cópia do banco por semana e apagar as com mais de 30 dias (R18, R20, R21) | Administrador | Contínuo |
| Decidir o que fazer com contas de menores cujo responsável não responde ao pedido de autorização (hoje elas funcionam com todos os compartilhamentos desligados) | Controlador e assessoria jurídica | Pendente |
| Rodar de novo o teste completo da IA com dados fictícios (R4, R5) | Equipe técnica e administrador | Feito em 22/12/2026: 14 de 14 etapas |
| Revisar este documento antes de liberar a IA externa e a cada mudança relevante | Encarregado | Contínuo |

## 6. Conclusão (para o controlador preencher)

_(Parecer do controlador e do encarregado sobre a aceitação dos riscos residuais, data e assinatura.)_
