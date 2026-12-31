import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { APP_NAME } from "@/lib/brand";
import { encryptionMode } from "@/lib/data-crypto";
import { privacyContact, privacyController } from "@/lib/env";
import { LegalPage, LegalSection } from "../_components/legal";

export const metadata: Metadata = {
  title: "Política de Privacidade",
  description: `Como o ${APP_NAME} trata os seus dados pessoais e de saúde, em linha com a LGPD.`,
};

export default function PrivacyPage() {
  const contact = privacyContact();
  const controller = privacyController();
  // Só descreve a segunda camada de criptografia quando ela está ligada neste servidor.
  const textsEncrypted = encryptionMode() === "ativa";
  return (
    <LegalPage
      title="Política de Privacidade"
      updated="25 de dezembro de 2026"
      intro={
        <p>
          Esta política explica quais dados o {APP_NAME} coleta, para que eles servem, com quem são compartilhados e como você controla tudo isso, em linha com a Lei
          Geral de Proteção de Dados (Lei nº 13.709/2018 — LGPD). Em resumo: usamos seus dados só para fazer o app funcionar para você, não vendemos dados, não
          exibimos anúncios e você pode exportar ou apagar tudo quando quiser.
        </p>
      }
    >
      <LegalSection title="1. Dados que coletamos">
        <ul>
          <li>
            <strong>Cadastro e acesso:</strong> e-mail, data de nascimento e, se você quiser informar, peso e altura (opcionais; para menores de 18 anos, nunca
            usados em metas ou comparações). O nome inicial vem do e-mail e pode ser trocado. O acesso é por um código de 6 dígitos enviado ao e-mail, válido por
            10 minutos e de uso único (guardamos só um código irreversível dele). Senha é opcional e, se criada, fica apenas como hash scrypt. Se você entrar com o
            Google, recebemos do Google apenas seu nome, e-mail e um identificador da conta. Para menores de 18 anos, também o e-mail do responsável legal, usado
            só para pedir a autorização dele e para o convite ao painel da família.
          </li>
          <li>
            <strong>Painel da família:</strong> para a conta do responsável, nome, e-mail, data de nascimento (para confirmar a maioridade) e senha (só como hash). Para
            a conta do adolescente, o vínculo com o responsável, as permissões definidas por ele, o total de minutos de uso por dia (sem registrar telas, horários ou o
            que foi feito) e o histórico das ações da supervisão.
          </li>
          <li>
            <strong>Perfil e rotina:</strong> objetivos, nível de experiência, local e dias de treino, equipamentos disponíveis, atividades preferidas, horários de sono, refeições e treino,
            preferências e restrições alimentares, alergias e limitações físicas que você informar.
          </li>
          <li>
            <strong>Dados de saúde e bem-estar (dados sensíveis):</strong> sono, hidratação, check-ins de energia, dor muscular, humor e estresse, treinos, séries e
            cargas (com a duração e os recordes calculados a partir deles), refeições e diário alimentar (alimentos e quantidades que você registrar), hábitos,
            metas, recordes e anotações do diário.
          </li>
          <li>
            <strong>Fichas de treino importadas:</strong> fotos, capturas de tela e PDFs da ficha são lidos no próprio aparelho (o arquivo não é enviado ao app). Só
            se você escolher a leitura com IA (quando disponível e autorizada em Ajustes › Assistente), a imagem é enviada ao provedor de IA apenas para essa leitura.
            Fica guardado só o que você confere e salva na revisão.
          </li>
          <li>
            <strong>Organização:</strong> compromissos, tarefas e, se você conectar, eventos do Google Agenda.
          </li>
          <li>
            <strong>Assistente:</strong> as conversas com o assistente e as lembranças que você pedir para ele guardar (no máximo 30 frases curtas, só depois da sua
            confirmação), que você pode ver e apagar em Ajustes › Assistente.
          </li>
          <li>
            <strong>Dados técnicos:</strong> cookie de sessão, aparelho e navegador de cada sessão (para você ver e desconectar aparelhos), inscrições de notificação
            do aparelho e registros de tentativas de acesso, cadastro e envio de e-mails (com o endereço IP e o e-mail transformados em códigos irreversíveis),
            usados para segurança e proteção contra abuso. Também contamos quantas alterações a conta faz por dia (só o número), para impedir abusos.
          </li>
          <li>
            <strong>Convites:</strong> o seu código de convite e, se você entrou pelo convite de alguém, o vínculo com essa conta, para a contagem de convites (quem
            convidou vê só números, nunca o seu nome, e-mail ou dados). Para impedir cadastros em massa, guardamos também um código irreversível da rede usada no
            cadastro.
          </li>
          <li>
            <strong>Pontos e ranking:</strong> os pontos de cada dia, calculados no servidor a partir dos registros que você já faz (treino ou descanso, água, refeições,
            hábitos, tarefas, sono e check-in). Eles medem organização e constância: peso, medidas, cargas, calorias e as suas respostas não entram na conta. Os pontos são
            só seus. O ranking é opcional e só para maiores de 18 anos: quem escolhe participar aparece com um apelido sorteado pelo app, a posição e o total de pontos,
            nunca com nome, foto, e-mail, idade ou registros, e pode sair quando quiser.
          </li>
          <li>
            <strong>Origem do cadastro:</strong> só a categoria do canal por onde você chegou (por exemplo, Google, Instagram, WhatsApp ou indicação), sem o endereço
            completo da página de origem. Serve para sabermos quais canais trazem novas pessoas.
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="2. Para que usamos">
        <ul>
          <li>Montar seu painel, planos de treino, sugestões de refeição, lista de compras, lembretes e relatórios de evolução.</li>
          <li>Adaptar as recomendações à sua idade, aos seus objetivos e às limitações que você informar.</li>
          <li>Calcular os seus pontos, níveis e missões e, se você escolher participar, a sua posição no ranking.</li>
          <li>Enviar as notificações que você ativar, nos horários que escolher.</li>
          <li>Proteger contas e o serviço contra acessos indevidos, cadastros automatizados e abusos.</li>
          <li>Medir o uso de forma agregada (dias em que o app foi usado e quais funcionalidades), para melhorar o app e planejar a capacidade.</li>
        </ul>
        <p>Não usamos seus dados para publicidade, não traçamos perfil para terceiros e não vendemos informações.</p>
      </LegalSection>

      <LegalSection title="3. Bases legais">
        <ul>
          <li>
            <strong>Execução do contrato</strong> (art. 7º, V): dados de cadastro e de uso necessários para prestar o serviço.
          </li>
          <li>
            <strong>Consentimento específico e destacado</strong> (art. 11, I): dados de saúde e bem-estar, autorizados por você no cadastro (e, para menores de 18
            anos, também pelo responsável). Você pode revogar a qualquer momento apagando a conta.
          </li>
          <li>
            <strong>Consentimento</strong> (art. 7º, I): assistente de IA com provedor externo, Google Agenda, notificações e participação no ranking — todos opcionais e
            revogáveis quando você quiser.
          </li>
          <li>
            <strong>Legítimo interesse e segurança</strong> (art. 7º, IX): registros de acesso e mecanismos antiabuso, mantidos pelo menor tempo possível.
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="4. Crianças e adolescentes">
        <p>
          O {APP_NAME} é destinado a pessoas a partir de 13 anos. Entre 13 e 17 anos, o cadastro exige a confirmação de que o responsável legal está ciente e de
          acordo; quando o envio de e-mails está ativo, o próprio responsável recebe um link para autorizar — e, se não autorizar, a conta e todos os dados são
          excluídos na hora. Enquanto ele não responde, tudo o que compartilha dados com outras pessoas ou serviços fica desligado. O app aplica regras de proteção: nada de dietas restritivas, contagem de calorias, metas de emagrecimento ou comentários sobre peso e forma do
          corpo; sono e treinos seguem referências da faixa etária; o assistente com provedor externo de IA fica indisponível; e o ranking de pontos não aceita menores de 18 anos, que
          acompanham só a própria pontuação. O tratamento sempre considera o melhor
          interesse do adolescente (art. 14 da LGPD) e o Estatuto Digital da Criança e do Adolescente (Lei nº 15.211/2025).
        </p>
        <p>
          <strong>Para pais e responsáveis:</strong> o app não tem anúncios, não cria perfis para publicidade, não tem conversa entre usuários e não vende dados.
          Pedidos de risco ao assistente (como dietas muito restritivas, jejum, remédios para emagrecer ou sinais de sofrimento) recebem uma orientação segura e
          o encaminhamento a profissionais, ao CVV (188) e ao SAMU (192). O único compartilhamento possível por escolha do adolescente é o link do profissional (por
          exemplo, um personal trainer), que depende da permissão do responsável no painel da família: mostra o nome, as fichas e o histórico de treinos (sem as
          observações pessoais do adolescente), permite editar só as fichas e pode ser revogado em Ajustes. Para pedir a exclusão da conta, tirar
          dúvidas ou fazer uma denúncia sobre algo que fira os direitos de uma criança ou de um adolescente, use a central de suporte (opção “Denúncia”) ou o
          contato da seção 11.
        </p>
        <p>
          <strong>Painel da família:</strong> o adolescente pode convidar o responsável (pelo e-mail informado no cadastro) para uma conta própria de acompanhamento.
          O vínculo só acontece com quem abre o link enviado a esse e-mail e declara ter 18 anos ou mais; cada conta aceita até dois responsáveis (o segundo é convidado, pelo painel, por quem já acompanha). No painel, o
          responsável vê o primeiro nome e a idade do adolescente, as permissões, as integrações, os links de profissionais ativos, o total de minutos de uso por dia
          e o histórico da supervisão. <strong>Ele não vê</strong> conversas com o assistente, diário, refeições, treinos, sono, peso, anotações nem lembretes. Por
          padrão, compartilhar com profissionais, conectar o Google Agenda e ativar testes ou cupons ficam desligados para menores até o responsável permitir, e
          desligar vale na hora (links revogados e Google desconectado). O responsável também pode definir um aviso de tempo de uso (que não bloqueia o app), pedir a
          exclusão da conta e dos dados do adolescente — que acontece 7 dias depois, com aviso ao adolescente para baixar os dados, e pode ser cancelada nesse
          prazo — e deixar de acompanhar a qualquer momento. O adolescente é avisado de cada mudança e vê, em Ajustes › Família, quem acompanha, as permissões
          aplicadas e o mesmo histórico. A supervisão termina automaticamente quando o adolescente completa 18 anos.
        </p>
      </LegalSection>

      <LegalSection title="5. Assistente de inteligência artificial">
        <p>
          O assistente funciona em modo básico, dentro do próprio app, sem enviar dados a terceiros. O modo com provedor externo de IA é opcional, só para maiores de
          18 anos, depende de ser liberado pela administração do app e do seu consentimento em Ajustes. Nesse modo, enviamos ao provedor apenas o necessário para
          responder: faixa etária (não a data de nascimento), objetivos, limitações informadas e os dados do app relacionados ao pedido.{" "}
          <strong>Seu nome, seu e-mail e sua data de nascimento nunca são enviados.</strong> Telefones, e-mails e números de documentos ou de cartão escritos no chat
          são trocados por marcadores antes do envio, e as fotos vão sem os metadados (como a localização). Menores de 18 anos usam sempre o modo básico.
        </p>
        <p>
          Quando o provedor é a <strong>Cloudflare Workers AI</strong> (modelo Gemma 4, do Google, distribuído sob a licença Apache 2.0 e executado na infraestrutura da Cloudflare), segundo a
          Cloudflare o conteúdo é processado só pelo tempo necessário para gerar a resposta, não é guardado depois e não é usado para treinar modelos. O
          processamento pode acontecer fora do Brasil, em servidores da Cloudflare. Há um limite diário de uso por pessoa e para o app; quando ele acaba, o modo
          básico continua funcionando.
        </p>
        <p>
          Quando o provedor é o Google Gemini no plano gratuito, o Google pode usar o conteúdo enviado para melhorar os próprios serviços, inclusive com revisão humana.
          Por isso, não escreva no chat informações que você não queira compartilhar. O provedor em uso é informado em Ajustes › Assistente.
        </p>
        <p>
          <strong>Memória do assistente:</strong> as lembranças que você confirmar ficam só na sua conta e servem para personalizar as respostas; no modo com IA
          externa, elas vão junto com o pedido, como o restante do contexto. Nenhuma lembrança é guardada sem a sua confirmação, e todas podem ser apagadas a qualquer
          momento.
        </p>
        <p>
          <strong>Alimentos por foto:</strong> com as mesmas condições (maior de 18 anos, IA ativada e consentimento), a foto de uma refeição que você escolher
          enviar é reduzida no seu aparelho e mandada ao provedor de IA só para estimar os alimentos e as porções. O app não guarda a imagem: fica salvo apenas o que
          você confirmar no diário, marcado como estimativa.
        </p>
      </LegalSection>

      <LegalSection title="6. Com quem compartilhamos">
        <p>Somente com operadores necessários para o serviço funcionar, sob contrato e com medidas de segurança:</p>
        <ul>
          <li>
            <strong>Vercel</strong> — hospedagem do aplicativo.
          </li>
          <li>
            <strong>Neon</strong> — banco de dados (servidores na região de São Paulo).
          </li>
          <li>
            <strong>Serviços de notificação do navegador</strong> (Apple, Google, Mozilla ou Microsoft, conforme o seu aparelho) — apenas o texto de cada lembrete, de
            forma criptografada.
          </li>
          <li>
            <strong>Google</strong> — somente se você entrar com o Google, conectar o Google Agenda ou ativar o assistente com o Gemini.
          </li>
          <li>
            <strong>Cloudflare</strong> — somente se a IA externa estiver liberada e você a ativar em Ajustes (maiores de 18 anos): o pedido ao assistente, com os
            dados necessários para responder, ou a foto que você escolher enviar.
          </li>
          <li>
            <strong>Serviço de envio de e-mails</strong> (Brevo ou Resend, conforme a configuração) — apenas seu e-mail e o conteúdo das mensagens de conta
            (confirmação de e-mail, nova senha, aviso de alteração de senha e pedido de autorização do responsável). Nenhum dado de saúde vai por e-mail. O serviço
            registra a entrega e, como estatística dele, a abertura e os cliques nos links das mensagens; o app consulta apenas se cada mensagem foi entregue.
          </li>
        </ul>
        <p>
          Duas funções usam serviços públicos sem enviar dados pessoais: ao consultar um <strong>código de barras</strong>, nosso servidor envia ao Open Food Facts
          (base aberta de rótulos de alimentos) apenas o número do código — nada sobre você; e o <strong>registro de água por voz</strong> e o{" "}
          <strong>ditado no assistente</strong> usam o reconhecimento de fala do próprio navegador (Google no Chrome, Apple no Safari), que devolve ao app só o texto
          da frase. O app não grava áudio nem vídeo: a imagem da câmera
          usada para ler o código de barras fica no seu aparelho.
        </p>
        <p>
          Alguns desses fornecedores podem processar dados fora do Brasil; nesses casos, a transferência segue o art. 33 da LGPD, com garantias contratuais dos
          próprios fornecedores. Também podemos fornecer dados quando exigido por lei ou ordem judicial.
        </p>
      </LegalSection>

      <LegalSection title="7. Segurança e isolamento">
        <ul>
          <li>Conexões sempre criptografadas (HTTPS) e cabeçalhos de segurança rígidos.</li>
          <li>Senhas com hash scrypt; credenciais do Google Agenda criptografadas com AES-256-GCM. O banco de dados também é criptografado em repouso pelo provedor.</li>
          {textsEncrypted && (
            <li>
              Os dados mais pessoais recebem uma segunda camada de criptografia (AES-256-GCM), com uma chave que não fica no banco: diário, conversas e lembranças do
              assistente, peso, altura, sono, respostas do check-in, alergias, limitações físicas, anotações de dor, bem-estar e treinos, metas, hábitos, tarefas,
              compromissos, avisos, mensagens ao suporte, o e-mail do responsável e o das contas Google vinculadas. Nome, e-mail de acesso, data de nascimento, datas
              dos registros, nomes de alimentos e fichas e os demais números (como cargas e quantidades) seguem protegidos pelas demais medidas desta seção.
            </li>
          )}
          <li>Cada registro pertence a uma única conta e todas as consultas são filtradas pela conta conectada: uma pessoa não acessa os dados de outra.</li>
          <li>Limites de tentativas, proteção contra robôs e bloqueio de e-mails descartáveis no cadastro.</li>
          <li>
            Confirmação de e-mail e links de uso único com validade curta (confirmação: 24 horas; nova senha: 1 hora), guardados apenas como hash. A troca de
            senha desconecta os outros aparelhos. Com o envio de e-mails ativo, o cadastro não revela se um e-mail já tem conta.
          </li>
          <li>
            Em Ajustes › Segurança você vê os aparelhos conectados e pode desconectar cada um ou todos de uma vez. Um aparelho sem uso por 30 dias é desconectado; com
            uso, a cada 180 dias é preciso entrar de novo.
          </li>
          <li>Criar ou trocar a senha e excluir a conta pedem uma confirmação de que é você: a senha atual, um login recente ou um código enviado ao seu e-mail.</li>
          <li>
            A equipe de administração acessa apenas dados de cadastro (nome, e-mail, datas, plano e situação da conta), para suporte e segurança, com permissão
            conferida no servidor e verificação em duas etapas. Cada ação e cada consulta a esses dados fica registrada, assim como as tentativas recusadas de abrir o painel. O painel não mostra treinos, refeições, sono, hidratação, anotações nem conversas. Quando você abre uma solicitação na central de ajuda, a equipe vê o que você escreveu nela (e, se você permitir, o tipo de aparelho e de navegador), para poder responder.
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="8. Por quanto tempo guardamos">
        <ul>
          <li>
            Dados da conta: enquanto ela existir. Ao apagar a conta, todos os dados são excluídos do app na hora. A administração guarda cópias de segurança cifradas do
            banco, só para recuperar o app em caso de perda; cada cópia é apagada em até 30 dias.
          </li>
          <li>Registros de tentativas de acesso: até 2 dias. Registro de notificações enviadas: até 7 dias. Central de notificações (histórico dos avisos que o app mostrou a você): até 90 dias. Solicitações de suporte: enquanto estiverem abertas e até 1 ano depois de resolvidas (ou até a exclusão da conta). Relatórios em PDF: montados na hora, a seu pedido, e não ficam guardados. Histórico do plano (testes gratuitos, cupons e benefícios, sem nenhum dado de pagamento): enquanto a conta existir. Sessões: até 30 dias sem uso (no máximo 180 dias). Contagem de alterações por dia: só a do último dia de uso.</li>
          <li>Links e códigos de acesso enviados por e-mail: apagados 1 dia depois de usados ou vencidos. Registro de e-mails enviados (sem o endereço em texto): até 90 dias.</li>
          <li>Cadastros que exigem confirmação de e-mail e não são confirmados em 7 dias são apagados.</li>
          <li>Painel da família: minutos de uso por dia até 90 dias; histórico da supervisão até 1 ano; vínculos e permissões enquanto as contas existirem. A exclusão pedida pelo responsável acontece 7 dias depois do pedido.</li>
          <li>Pontos de cada dia: enquanto a conta existir. Participação no ranking (apelido e pontos): até você sair dele, o que apaga a participação na hora.</li>
          <li>Métricas de uso (dias de uso e funcionalidades usadas): até 400 dias. Registro de erros do servidor: 30 dias. Registro de ações, consultas e tentativas recusadas no painel administrativo: 1 ano.</li>
          <li>Durante a apuração de um incidente de segurança ou por obrigação legal, os registros técnicos (erros, envios de e-mail e painel administrativo) podem ser guardados por mais tempo, só para esse fim.</li>
          <li>
            Histórico de recuperação do provedor de banco de dados: no plano atual, guarda as últimas 6 horas. O que você apaga some dele nesse prazo.
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="9. Seus direitos">
        <p>Pela LGPD (art. 18), você pode confirmar o tratamento, acessar, corrigir, levar seus dados para outro serviço, revogar consentimentos e pedir a exclusão:</p>
        <ul>
          <li>
            <strong>Acessar e exportar:</strong> Ajustes › Seus dados › Baixar meus dados (arquivo JSON com tudo o que está na sua conta).
          </li>
          <li>
            <strong>Corrigir:</strong> diretamente nas telas do app e em Ajustes.
          </li>
          <li>
            <strong>Revogar consentimentos:</strong> assistente com IA externa, Google Agenda e notificações podem ser desligados em Ajustes.
          </li>
          <li>
            <strong>Excluir:</strong> Ajustes › Seus dados › Excluir conta. O responsável por um adolescente também pode pedir a exclusão pelo painel da família.
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="10. Cookies">
        <p>
          Usamos um cookie essencial de sessão, para manter você conectado com segurança, e um cookie de preferência que guarda apenas o tema escolhido (escuro,
          claro ou automático). Na página inicial e no cadastro, um cookie de origem guarda só a categoria do canal por onde você chegou (por exemplo, Google ou
          WhatsApp) por até 30 dias e é apagado quando a conta é criada. Não usamos cookies de publicidade, de terceiros nem de rastreamento entre sites.
        </p>
        <p>
          A página inicial conta visitas e cliques no botão de criar conta de forma anônima: guardamos apenas o total de cada dia por origem, sem endereço IP e sem
          nada que identifique quem visitou.
        </p>
        <p>
          Quando você registra água sem internet, o registro fica guardado no próprio aparelho (armazenamento local do navegador) até ser enviado, o que acontece
          automaticamente quando a conexão volta.
        </p>
      </LegalSection>

      <LegalSection id="contato" title="11. Contato">
        {controller && (
          <p>
            Controlador dos dados: <strong>{controller}</strong>.
          </p>
        )}
        {contact ? (
          <p>
            Encarregado pelo tratamento de dados: <strong>{contact}</strong>. Responderemos às solicitações nos prazos da LGPD. Você também pode recorrer à Autoridade
            Nacional de Proteção de Dados (ANPD).
          </p>
        ) : (
          <p>
            O canal do encarregado pelo tratamento de dados será publicado nesta seção. Enquanto isso, todos os direitos acima podem ser exercidos diretamente no app,
            em Ajustes. Você também pode recorrer à Autoridade Nacional de Proteção de Dados (ANPD).
          </p>
        )}
        <p>
          Se esta política mudar de forma relevante, avisaremos no app antes de a mudança valer. Veja também os{" "}
          <Link href="/termos" className="font-semibold text-go underline decoration-leaf/50 underline-offset-2 hover:decoration-leaf">
            Termos de Uso
          </Link>
          .
        </p>
      </LegalSection>
    </LegalPage>
  );
}
