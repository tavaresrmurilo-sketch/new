# Avaliação: apps nativos para iPhone e Android

Situação em dezembro de 2026. **Decisão atual: manter a PWA** (o app instalável pelo navegador) e **não fazer nenhum pagamento** por enquanto. Este documento resume o que um app nativo traria, o que custa e uma ordem sugerida, para decidir quando fizer sentido.

## O que a PWA já entrega hoje

| Recurso | Situação na PWA |
|---|---|
| Instalar na tela inicial | Sim, no iPhone (Safari › Compartilhar › Adicionar à Tela de Início) e no Android (Chrome › Instalar app). |
| Notificações com o app fechado | Sim. No iPhone, com iOS 16.4 ou mais novo e o app aberto pela Tela de Início (já confirmado num iPhone real: água, refeições, sono e check-in da manhã). |
| Funcionar sem internet | Parcial: telas abertas continuam registrando (séries do treino, água) e sincronizam depois; telas nunca abertas mostram uma página offline. |
| Câmera (código de barras, foto da ficha) | Sim, pelo navegador. |
| Tela sempre ligada no treino e no modo de preparo | Sim (Screen Wake Lock), onde o navegador permite. |
| Apple Saúde / Health Connect | **Não**: navegadores não têm acesso a esses dados. |
| Apple Watch / Wear OS | Só espelhando as notificações do celular. |
| Widgets na tela inicial | **Não**. |
| Botões nas notificações ("Adiar 30 min") | Android e computador sim; iPhone não mostra botões em notificações web. |

## O que exigiria app nativo

### 1. Capacitor (casca nativa para o mesmo app)

- **O que é:** um projeto de código aberto (licença MIT) que empacota o app web num app nativo para iOS e Android, com acesso a recursos nativos por plugins.
- **Vantagem:** reaproveita quase todo o código atual (Next.js + React). As telas continuam as mesmas.
- **Atenção:** o app atual depende do servidor (renderização no servidor e ações do servidor). A casca nativa abriria o endereço publicado, o que a Apple aceita só se o app oferecer recursos nativos de verdade. Sem eles, há risco de recusa por ser "apenas um site" (diretriz 4.2 da App Store). Por isso a casca só vale junto com Saúde, notificações nativas ou widgets.
- **Esforço estimado:** 2 a 4 semanas para a casca, notificações nativas e a publicação inicial nas duas lojas.

### 2. Apple Saúde (HealthKit) e Health Connect (Android)

- **O que traria:** importar passos, treinos, frequência cardíaca, sono e peso (só com autorização da pessoa), e opcionalmente gravar os treinos do app.
- **Como:** pelo Capacitor, com plugins da comunidade para HealthKit e Health Connect (escolher e validar o plugin na hora, pois mudam com frequência), ou com código nativo (Swift e Kotlin).
- **Exigências:**
  - Apple: justificar cada tipo de dado no pedido de permissão e na revisão; dados de saúde não podem ir para publicidade nem para terceiros.
  - Google: formulário de declaração de permissões do Health Connect, revisado pelo Google antes da publicação.
  - LGPD: consentimento específico para dados de saúde (o app já tem a base para isso).
- **Esforço estimado:** 2 a 3 semanas depois da casca nativa (leitura de passos, treinos e sono, com testes em aparelhos reais).

### 3. Apple Watch e Wear OS

- **Apple Watch:** exige um app watchOS em Swift/SwiftUI. O Capacitor não gera apps de relógio, e o app do relógio troca dados com o do celular. Uso típico: ver a ficha do dia, marcar séries e o cronômetro de descanso no pulso.
- **Wear OS:** app próprio em Kotlin (Compose for Wear OS).
- **Esforço estimado:** 4 a 8 semanas por plataforma, com aparelhos reais para testar.
- **Hoje:** o relógio já mostra as notificações do app quando espelha as do celular.

### 4. Widgets

- **iPhone:** WidgetKit em Swift; dados compartilhados com o app por App Group. Exemplos: água do dia, próximo treino, próxima refeição.
- **Android:** App Widgets (Jetpack Glance, Kotlin).
- **Esforço estimado:** 1 a 2 semanas por plataforma, depois da casca nativa.

### 5. Notificações nativas

- **Ganhos:**
  - botões nas notificações também no iPhone;
  - notificações locais agendadas no próprio aparelho (chegam mesmo sem internet no horário);
  - menos dependência da permissão de push do navegador.
- **Como:** APNs (Apple) e FCM (Firebase Cloud Messaging), ambos gratuitos. O servidor atual mudaria o envio de Web Push para APNs/FCM nos aparelhos do app nativo, mantendo o Web Push para quem usa a PWA.
- **Esforço estimado:** já incluído na casca nativa (item 1), com 1 semana a mais para notificações locais agendadas.

### 6. Offline completo

- **O que falta para funcionar 100% sem internet:**
  - banco local no aparelho (SQLite);
  - sincronização com resolução de conflitos;
  - telas que não dependam do servidor para abrir.
- **Esforço estimado:** 3 a 6 semanas. É o item mais trabalhoso, porque o app hoje renderiza as telas no servidor.

## Custos de publicação (sem contratar nada agora)

| Item | Custo | Observação |
|---|---|---|
| Apple Developer Program | US$ 99 por ano (cobrado em reais pela Apple) | Obrigatório para publicar na App Store e usar HealthKit e APNs. |
| Google Play Console | US$ 25, pagamento único | Obrigatório para publicar na Play Store. |
| APNs e FCM (notificações) | Gratuitos | — |
| Mac para gerar o app de iPhone | Já ter um Mac, ou serviço de build na nuvem | Serviços de CI com macOS têm planos gratuitos limitados. Exemplos: minutos de macOS no GitHub Actions; Codemagic. |
| Aparelhos para teste | iPhone e Android reais | Simuladores não testam HealthKit, notificações e relógio de verdade. |

Nenhum desses custos foi contratado.

## Ordem sugerida, se e quando decidir

1. **Android primeiro:** casca Capacitor, notificações FCM e Health Connect. É mais barato (US$ 25 únicos) e a revisão é mais previsível.
2. **iPhone:** casca, APNs, notificações locais e HealthKit, quando houver orçamento para o Apple Developer Program e um Mac ou build na nuvem.
3. **Widgets** (água do dia, próximo treino): rápidos depois da casca nativa.
4. **Relógios:** só se o uso no treino justificar; é o maior esforço por funcionalidade.

Até lá, a PWA continua sendo o caminho principal, sem custo e com as mesmas contas, dados e histórico.
