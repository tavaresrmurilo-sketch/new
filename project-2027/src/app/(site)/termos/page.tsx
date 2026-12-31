import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { APP_NAME, FORMER_NAME } from "@/lib/brand";
import { LEGAL_UPDATED, LegalPage, LegalSection } from "../_components/legal";

export const metadata: Metadata = {
  title: "Termos de Uso",
  description: `Regras de uso do ${APP_NAME}, plataforma de saúde, alimentação, atividade física e hábitos saudáveis.`,
};

export default function TermsPage() {
  return (
    <LegalPage
      title="Termos de Uso"
      updated={LEGAL_UPDATED}
      intro={
        <div className="space-y-3">
          <p>
            Ao criar uma conta no {APP_NAME}, você concorda com estes termos. Eles existem para que a plataforma seja segura, útil e justa para todas as pessoas que a
            usam. Leia também a{" "}
            <Link href="/privacidade" className="font-semibold text-go underline decoration-leaf/50 underline-offset-2 hover:decoration-leaf">
              Política de Privacidade
            </Link>
            .
          </p>
          <p>
            {APP_NAME} é o novo nome do {FORMER_NAME}. Só o nome e a marca mudaram: quem já tinha conta continua com a mesma conta, e os termos aceitos no cadastro
            seguem valendo para ela, com o nome atual.
          </p>
        </div>
      }
    >
      <LegalSection title={`1. O que é o ${APP_NAME}`}>
        <p>
          Uma plataforma gratuita para organizar alimentação, atividade física, hidratação, sono e hábitos: planejamento de refeições, receitas, lista de compras,
          planos e registro de treinos, lembretes, painel diário, acompanhamento da evolução e um assistente para tirar dúvidas e organizar a rotina.
        </p>
      </LegalSection>

      <LegalSection title="2. Não substitui profissionais de saúde">
        <p>
          <strong>As informações do app são orientações gerais de bem-estar.</strong> Elas não são diagnóstico, prescrição, tratamento nem acompanhamento médico,
          nutricional, psicológico ou de educação física. Consulte profissionais habilitados antes de mudar sua alimentação ou começar um programa de exercícios —
          principalmente se você tiver condições de saúde, lesões, gestação, uso de medicamentos ou qualquer dúvida.
        </p>
        <p>
          Pare imediatamente qualquer exercício se sentir dor, tontura, falta de ar fora do normal ou mal-estar. Em emergências, ligue para o SAMU (192). Se estiver
          passando por sofrimento emocional, o CVV atende 24 horas pelo 188.
        </p>
      </LegalSection>

      <LegalSection title="3. Quem pode usar">
        <ul>
          <li>Pessoas a partir de 13 anos.</li>
          <li>
            Entre 13 e 17 anos, somente com a ciência e a concordância do responsável legal, que deve acompanhar o uso. Quando o envio de e-mails está ativo, o
            responsável confirma a autorização por um link; se não autorizar, a conta é excluída.
          </li>
          <li>
            Para menores, o app aplica regras próprias: sem dietas restritivas, contagem de calorias ou metas de emagrecimento, sem assistente com IA externa e fora do
            ranking de pontos.
          </li>
          <li>
            O responsável pode acompanhar a conta pelo painel da família, com uma conta própria criada a partir do convite enviado ao e-mail dele. Para contas de
            menores, compartilhar com profissionais, conectar o Google Agenda e ativar testes ou cupons dependem da permissão do responsável, e o programa de
            convites não vale. O painel não mostra conversas, diário, refeições, treinos nem sono, e o adolescente é avisado de cada mudança feita nele.
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="4. Sua conta">
        <ul>
          <li>Informe dados verdadeiros, em especial a data de nascimento: ela define as recomendações adequadas à sua idade.</li>
          <li>
            Cada conta é pessoal e intransferível. O acesso é feito com um código de uso único enviado ao seu e-mail (ou pelo Google): mantenha seu e-mail
            protegido e nunca passe o código para outra pessoa. Se criar uma senha, guarde-a com cuidado. Se suspeitar de acesso indevido, use “Sair de todos os
            aparelhos” em Ajustes › Segurança.
          </li>
          <li>Você pode exportar seus dados ou excluir a conta a qualquer momento, em Ajustes.</li>
        </ul>
      </LegalSection>

      <LegalSection title="5. Uso aceitável">
        <p>Não é permitido:</p>
        <ul>
          <li>criar contas em massa, automatizar cadastros ou acessos, ou contornar limites e proteções de segurança;</li>
          <li>tentar acessar dados de outras pessoas, explorar falhas ou sobrecarregar o serviço;</li>
          <li>usar o assistente para obter conteúdo ilegal, perigoso ou que incentive transtornos alimentares, uso de substâncias ou automutilação;</li>
          <li>compartilhar links de acesso do profissional com quem não deveria vê-los;</li>
          <li>criar registros falsos ou automáticos para somar pontos no ranking.</li>
        </ul>
        <p>
          Os pontos servem só para você acompanhar a sua constância: não valem dinheiro nem prêmios. O ranking é opcional, só para maiores de 18 anos, e mostra um apelido
          sorteado pelo app.
        </p>
        <p>Contas que violarem estas regras podem ser suspensas ou excluídas para proteger as demais pessoas.</p>
      </LegalSection>

      <LegalSection title="6. Assistente e conteúdo gerado">
        <p>
          As respostas do assistente — inclusive as geradas por provedores de inteligência artificial — podem conter erros. Confira antes de seguir e use o bom senso.
          O assistente só cria ou altera algo na sua conta depois que você confirma. Receitas sugeridas respeitam as alergias e restrições cadastradas, mas confira
          sempre os ingredientes e os rótulos dos produtos.
        </p>
      </LegalSection>

      <LegalSection title="7. Acesso do profissional">
        <p>
          Você pode gerar um link para um personal trainer ou professor ver e ajustar suas fichas de treino. Ele vê somente fichas e histórico de treinos. Você
          escolhe a validade e pode revogar o link quando quiser; o que for alterado por esse link é de responsabilidade de quem o usou.
        </p>
      </LegalSection>

      <LegalSection title="8. Planos, cupons e cobrança">
        <ul className="list-disc space-y-2 pl-5">
          <li>
            Hoje o {APP_NAME} não faz nenhuma cobrança e não pede dados de pagamento. O plano Premium aparece só como apresentação: não há assinatura, teste nem
            cupom, e tudo o que existe no app continua gratuito.
          </li>
          <li>
            Se um dia a equipe oferecer benefícios sem custo, como um teste do plano Premium ou cupons, a conta volta sozinha para o plano Free quando o prazo termina, sem
            perder nenhum registro.
          </li>
          <li>Se um dia houver planos pagos, você será avisado antes, com as condições, e só pagará se escolher assinar.</li>
        </ul>
      </LegalSection>
      <LegalSection title="9. Suporte">
        <p>Dúvidas, problemas, sugestões e elogios podem ser enviados pela central de ajuda do app. A resposta aparece na própria solicitação e na central de notificações.</p>
      </LegalSection>
      <LegalSection title="10. Disponibilidade e mudanças">
        <p>
          Trabalhamos para manter o serviço estável e seguro, mas ele pode passar por manutenções, mudanças ou interrupções. Lembretes dependem do aparelho, do
          navegador e da conexão e podem atrasar ou não chegar. Funcionalidades podem ser criadas, alteradas ou descontinuadas; mudanças relevantes nestes termos
          serão avisadas no app.
        </p>
      </LegalSection>

      <LegalSection title="11. Responsabilidade">
        <p>
          O {APP_NAME} é oferecido gratuitamente, “no estado em que se encontra”. Na medida permitida pela lei, não respondemos por decisões de saúde, alimentação
          ou treino tomadas apenas com base no app, nem por danos causados por uso em desacordo com estes termos. Nada aqui limita direitos garantidos pelo Código de
          Defesa do Consumidor.
        </p>
      </LegalSection>

      <LegalSection title="12. Lei aplicável">
        <p>Estes termos seguem as leis da República Federativa do Brasil.</p>
      </LegalSection>
    </LegalPage>
  );
}
