# PROJECT 2027 — versão 1.0

Lançamento público. O app não foi reconstruído: domínio, identidade visual, contas, históricos e
funcionalidades continuam os mesmos. A migração `0023` só acrescenta (tabela de códigos de acesso e
peso/altura opcionais no perfil).

## O que muda para quem usa

- **Cadastro em menos de um minuto.** Só e-mail e data de nascimento; peso e altura são opcionais
  (e ficam recolhidos para adolescentes). Nada de senha, objetivos, dieta, treinos prontos ou
  atividades obrigatórios: tudo isso fica em Ajustes ou no passo a passo opcional
  ("Personalizar em 1 minuto", em `/personalizar`).
- **Entrar com código.** Quem já tem conta digita o e-mail e o código de 6 dígitos que chega na
  hora. Login com Google continua. Contas antigas com senha podem usar "Prefere entrar com a sua senha?".
  Avisos de uma tentativa (como "Código incorreto") somem assim que a pessoa tenta de novo.
- **Adolescentes (13 a 17 anos).** Depois de identificar a idade, o cadastro pede o e-mail e a
  ciência do responsável, que recebe o pedido de autorização e pode criar o acesso ao painel da família.
- **Planos.** Página inicial com os planos Free (tudo o que existe hoje) e Premium (R$ 19,90/mês,
  em breve, sem cobrança).

## Segurança do código de acesso

6 dígitos com gerador criptográfico, 10 minutos, uso único, 5 tentativas por código, novo pedido
invalida o anterior, limites por e-mail e por rede, só HMACs no banco e a mesma resposta exista ou
não a conta. Detalhes no README (seção "Cadastro, acesso por código e proteção contra abuso").

## IA externa

Continua **desligada**. A liberação no painel passou a exigir também a confirmação de que o RIPD, o
registro das operações e o plano de incidentes foram aprovados (7 confirmações). Menores de 18 anos
seguem sempre no modo básico.

## Reversão

Ver [`reversao.md`](reversao.md): desligar a funcionalidade no painel, "Instant Rollback" na Vercel
ou reverter o PR. As migrações são aditivas, então a versão anterior funciona com o banco atual.
