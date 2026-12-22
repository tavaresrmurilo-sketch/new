# IA externa: licença do modelo, termos da Cloudflare e privacidade

Revisado em 18/12/2026. Fontes oficiais lidas nesta data; revise de novo antes de liberar a IA externa e a cada mudança de termos.

## 1. Licença do modelo: Gemma 4 — Apache License 2.0

| Item | Situação |
|---|---|
| Modelo usado | `@cf/google/gemma-4-26b-a4b-it` (Gemma 4 26B A4B, do Google), hospedado pela Cloudflare Workers AI |
| Licença | **Apache License, Version 2.0 (janeiro de 2004)**, aprovada pela OSI |
| Fonte 1 | O catálogo da Cloudflare aponta como termos do modelo `https://ai.google.dev/gemma/docs/gemma_4_license`, que redireciona para `https://gemma.ai/resources/apache-2/` ("Apache License 2.0 - Gemma Docs", com o texto integral da licença) |
| Fonte 2 | Google Open Source Blog, 02/04/2026, "Gemma 4: Expanding the Gemmaverse with Apache 2.0": "Gemma 4 models are the first in the Gemmaverse to be released under the OSI-approved Apache 2.0 license" |
| Licenças anteriores | Gemma 1 a 3 usavam os "Gemma Terms of Use" com a "Gemma Prohibited Use Policy". Para o Gemma 4 vale a Apache 2.0. |

O que a Apache 2.0 significa para o app:

- O app **não redistribui** o modelo: usa a inferência hospedada pela Cloudflare. As obrigações da licença (cópia da licença, avisos de NOTICE, indicação de alterações) se aplicam a quem redistribui o modelo ou obras derivadas. Se um dia o modelo for distribuído junto com o app (por exemplo, rodando no aparelho), será preciso incluir a licença e os avisos.
- A licença permite uso comercial e não restringe as respostas geradas. Ela não concede uso das marcas do Google. O modelo vem "no estado em que se encontra", sem garantias. Por isso o app mantém as próprias proteções: triagem de pedidos de risco, validação de receitas, confirmação antes de qualquer gravação e menores sem IA externa.
- Além da licença do modelo, o uso pela Cloudflare segue a **AI Services Acceptable Use Policy** da Cloudflare (seção 2).

## 2. Termos da Cloudflare

| Documento | O que importa para o app |
|---|---|
| Política de Privacidade (vigente desde 04/11/2025) | "Cloudflare's Websites and Services are not intended for, nor designed to attract, individuals under the age of eighteen. Cloudflare does not knowingly collect or share personal information from any person under the age of eighteen… we will delete that information." Os clientes são "solely responsible" pela conformidade em relação aos próprios usuários finais. |
| Novos termos e política (a partir de 15/01/2027) | A idade mínima passa de 18 para 16 anos, "subject to local legal requirements". Continua excluindo quem tem de 13 a 15 anos. |
| Service-Specific Terms, Developer Platform (14/12/2026) | Entradas e saídas da Workers AI são "Customer Content" do cliente. O processamento pelos modelos hospedados pela Cloudflare segue o Data Processing Addendum (DPA). O uso fica sujeito à licença de cada modelo e à AI Services Acceptable Use Policy. |
| AI Services Acceptable Use Policy (em Service-Specific Terms › Other Terms, atualizada em 14/12/2026) | Vale também para os usuários finais do app, e o cliente responde pelo uso deles (1.3). O cliente define a finalidade do sistema (2.1). Proíbe, entre outros usos, material de abuso sexual infantil e sexualizar, aliciar ou explorar menores (3.2-a). Usos de "alto risco", ou seja, decisões relevantes sobre pessoas, inclusive em saúde, exigem avaliação de riscos, supervisão humana, testes e salvaguardas (4.1). A Cloudflare pode compartilhar conteúdo com autoridades ou com o fornecedor do modelo ao investigar violações. |
| Documentação "Data usage" da Workers AI | Retenção zero em inferências comuns, sem uso do conteúdo para treinar modelos, metadados operacionais (tokens, latência) guardados para cobrança e segurança. |
| Preços | Cota gratuita de 10.000 neurônios por dia para a conta. No Workers Free, passar disso só gera erro; no Workers Paid, o excedente é cobrado a US$ 0,011 por 1.000 neurônios. |

**Decisão do app:** menores de 18 anos **nunca** usam a IA externa; isso é bloqueado no servidor. Adultos só a usam depois da liberação pelo painel e do consentimento individual.

**Enquadramento na política de uso:**
- O assistente dá orientação geral de bem-estar e organização. Ele não diagnostica, não prescreve e não toma decisões sobre a pessoa.
- Tudo o que grava passa pela confirmação humana em um cartão. Receitas são validadas pelo app; estimativas de foto e de ficha passam pela revisão da pessoa.
- Pedidos de risco não chegam ao modelo.
- Por isso o uso não se encaixa como "alto risco". Mesmo assim, o app aplica as salvaguardas que a política pede: avaliação de riscos (esta revisão), testes (diagnóstico com dados fictícios) e supervisão humana.

## 3. Privacidade (LGPD)

- **Base legal:** consentimento específico do adulto em Ajustes › Assistente, válido só para o provedor informado e revogável a qualquer momento.
- **Minimização:**
  - nada de nome, e-mail ou data de nascimento;
  - contatos e documentos digitados são trocados por marcadores;
  - fotos vão sem metadados;
  - o histórico enviado é limitado às últimas 12 mensagens;
  - o app não usa AI Gateway nem logs da Cloudflare.
- **Transferência internacional (art. 33):** prevista na Política de Privacidade. As garantias vêm do DPA da Cloudflare, cuja aceitação deve ser conferida pelo titular da conta.
- **Registro:** consumo por pessoa só em números, guardado por 90 dias. Diagnósticos usam apenas dados fictícios e também são guardados por 90 dias.

## 4. Pendências antes de liberar ao público (atualizado em 18/12/2026)

| Item | Situação |
|---|---|
| DPA da Cloudflare aceito na conta | **Revisão informada como concluída pelo proprietário** (18/12/2026) |
| Conta só com o plano gratuito (sem Workers Paid) | **Confirmado pelo proprietário** no painel da Cloudflare (18/12/2026). O token ainda não tem Billing › Read, então o diagnóstico mostra "não confirmado" e a liberação pede a confirmação manual. |
| `PRIVACY_CONTROLLER` e `PRIVACY_CONTACT` | Feito: publicados na Política de Privacidade |
| Documentos de proteção de dados | Minutas em `docs/protecao-de-dados/` (RIPD, registro das operações, plano de incidentes), **aguardando revisão e aprovação** |
| Decisão sobre licença e termos (este documento) | Pendente: é a confirmação "termos" e "licença" no cartão IA externa |
| Revisão jurídica (LGPD e ECA Digital) | Pendente (recomendada) |
| Teste completo com dados fictícios antes de liberar | Aprovado de novo em 22/12/2026, às 03:43, em produção: 14 de 14 etapas, 425 neurônios, conta só com planos gratuitos confirmada pelo próprio token. A IA foi liberada pelo painel em 18/12/2026, antes deste teste; o anterior, de 18/12 às 02:52, tinha passado em 13 de 13. |
