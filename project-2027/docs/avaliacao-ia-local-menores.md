# Avaliação: IA local e gratuita para menores de 18 anos

Revisado em 18/12/2026.

**Requisitos:** gratuita, sem enviar dados de adolescentes a terceiros e com as mesmas proteções do app.

## Opções

| Opção | Custo | Dados saem do app? | Viabilidade hoje |
|---|---|---|---|
| 1. Modo básico atual (regras do app, sem modelo) | R$ 0 | Não | **Em produção.** Responde sobre refeições, receitas, treino, agenda, hidratação e organização do dia, e propõe tarefas e lembretes com confirmação. |
| 2. Modelo no próprio aparelho (WebGPU no navegador; Gemma 4 E2B/E4B, Apache 2.0) | R$ 0 de servidor | Não (roda no celular) | **Possível, mas com ressalvas** (abaixo) |
| 3. Modelo em servidor próprio gratuito (por exemplo, Ollama numa VM "Always Free") | R$ 0 em tese | Vai para um servidor seu | Lento só com CPU (poucos tokens por segundo); exige cadastro com cartão, manutenção e disponibilidade 24 horas por conta própria. Não recomendado. |
| 4. Cloudflare ou outro provedor externo | Cota gratuita | Sim | **Descartado para menores:** a política da Cloudflare não admite dados de menores de 18 (16 a partir de 15/01/2027). |

## Opção 2 em detalhe

**Vantagens:**
- O processamento fica no aparelho: nenhum dado do adolescente vai para terceiros.
- A licença Apache 2.0 permite distribuir o modelo, desde que se incluam a licença e os avisos.

**Problemas:**
- **Download:** o modelo tem de cerca de 1,3 a 3 GB por aparelho. Servir isso pela Vercel Hobby esgota a banda gratuita em poucas dezenas de downloads. Hospedar fora (Hugging Face ou Kaggle) expõe o IP do usuário a mais um serviço.
- **Compatibilidade:** exige WebGPU e memória (de 4 a 6 GB). Celulares antigos ou de entrada ficam de fora. Esquenta o aparelho e gasta bateria.
- **Qualidade e segurança:** modelos pequenos erram mais e seguem pior as regras. Para menores, a resposta livre exigiria filtros adicionais. O mais seguro seria limitar o modelo a reescrever, em linguagem mais natural, respostas que o modo básico já montou.

## Recomendação

1. **Lançar com o modo básico para menores (opção 1).** Ele já é gratuito e local, e não envia nada para fora.
2. Se houver demanda, fazer depois um **piloto opcional da opção 2 só para adultos**, com download autorizado pela pessoa, para medir compatibilidade e qualidade antes de pensar em adolescentes.
3. Em qualquer caso, manter as proteções atuais (triagem de risco, sem metas de peso para menores, confirmação antes de gravar). Revisar com a área jurídica antes de qualquer IA para menores.
