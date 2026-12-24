import { BarSeries } from "@/components/charts/bar-series";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ActionButton } from "@/components/ui/confirm-button";
import { Checkbox } from "@/components/ui/field";
import type { AiAdminStatus } from "@/lib/ai/diagnostic";
import { formatDayMonth } from "@/lib/dates";
import { enableExternalAi, runAiDiagnosticAction, toggleFlag } from "../../actions";

const KIND_LABEL: Record<string, string> = { conexao: "Conexão", rapido: "Teste rápido", completo: "Teste completo" };
const FEATURE_LABEL: Record<string, string> = { assistente: "Assistente", receitas: "Receitas", foto: "Fotos de refeição", ficha: "Fichas em imagem", diagnostico: "Diagnósticos" };
const n = new Intl.NumberFormat("pt-BR");

/**
 * IA externa (Cloudflare Workers AI): configuração sem valores secretos, liberação para o
 * público, consumo do dia (do app e por pessoa, só números), histórico e diagnóstico com dados
 * fictícios.
 */
export function AiCard({ status, daily }: { status: AiAdminStatus; daily: Array<{ date: string; value: number }> }) {
  const { setup, today, limits } = status;
  const share = limits.global > 0 ? Math.min(1, today.neurons / limits.global) : 0;
  const fmt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });
  const cloudflare = status.provider === "cloudflare";
  return (
    <Card>
      <div id="ia" className="scroll-mt-28" />
      <CardHeader
        label="IA externa"
        title={cloudflare ? `Cloudflare Workers AI · ${status.model}` : status.configured ? `Provedor ${status.provider}` : "IA externa não configurada"}
      />
      <CardBody>
        <dl className="grid grid-cols-1 gap-x-6 gap-y-3 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-xs text-dim">Configuração no servidor</dt>
            <dd className="mt-0.5 flex flex-wrap gap-1.5">
              <Badge tone={setup.tokenSet ? "ok" : "danger"}>{setup.tokenSet ? "Token definido" : "Sem token"}</Badge>
              <Badge tone={setup.accountValid ? "ok" : "danger"}>{setup.accountValid ? "Conta definida" : setup.accountSet ? "Conta inválida" : "Sem conta"}</Badge>
              <Badge tone={setup.modelValid ? "ok" : "danger"}>{setup.modelValid ? "Modelo gratuito" : "Modelo recusado"}</Badge>
            </dd>
            <p className="mt-1 text-[11px] text-dim">Os valores ficam só no servidor e nunca são exibidos.</p>
          </div>
          <div>
            <dt className="text-xs text-dim">Liberação para o público</dt>
            <dd className="mt-0.5">
              {status.publicEnabled ? <Badge tone="ok">Liberada (maiores de 18 com consentimento)</Badge> : <Badge tone="warn">Desligada: todos no modo básico</Badge>}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-dim">Tetos diários (cota gratuita: {n.format(limits.free)} neurônios)</dt>
            <dd className="mt-0.5 text-fg">
              App: {n.format(limits.global)} · por pessoa: {n.format(limits.user)}
            </dd>
          </div>
        </dl>

        <div className="mt-5">
          <div className="flex items-baseline justify-between gap-2 text-xs text-muted">
            <span>
              Consumo de hoje (dia UTC): <span className="num font-semibold text-fg">{n.format(today.neurons)}</span> de {n.format(limits.global)} neurônios
            </span>
            <span className="num font-semibold text-fg">{Math.round(share * 100)}%</span>
          </div>
          <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-surface-3" role="progressbar" aria-label="Consumo da IA hoje" aria-valuemin={0} aria-valuemax={limits.global} aria-valuenow={today.neurons}>
            <div className={share >= 0.9 ? "h-full rounded-full bg-danger" : share >= 0.7 ? "h-full rounded-full bg-warn" : "h-full rounded-full bg-accent"} style={{ width: `${share * 100}%` }} />
          </div>
          <ul className="mt-2 grid grid-cols-1 gap-x-6 gap-y-1 text-xs text-muted sm:grid-cols-2">
            <li>
              Tokens: {n.format(today.inputTokens)} de entrada · {n.format(today.outputTokens)} de saída
            </li>
            <li>
              Pessoas que usaram hoje: {n.format(today.people)} · maior consumo individual: {n.format(today.maxPerPerson)} · no limite: {n.format(today.peopleAtLimit)}
            </li>
            <li className="sm:col-span-2">
              Pedidos:{" "}
              {Object.keys(today.requestsByFeature).length === 0
                ? "nenhum hoje"
                : Object.entries(today.requestsByFeature)
                    .map(([k, v]) => `${FEATURE_LABEL[k] ?? k} ${n.format(v)}`)
                    .join(" · ")}
            </li>
          </ul>
          <p className="mt-2 text-[11px] text-dim">
            Neurônios calculados com os tokens informados pela Cloudflare e a tabela oficial de preços. A cota gratuita é da conta inteira da Cloudflare: confira também o painel Workers AI dela.
          </p>
        </div>

        <div className="mt-5">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-dim">Neurônios por dia (14 dias)</p>
          <BarSeries data={daily.map((d) => ({ label: formatDayMonth(d.date), value: d.value }))} height={130} tableCaption="Neurônios da IA externa por dia" />
        </div>

        <div className="mt-5 flex flex-wrap gap-2">
          <ActionButton action={runAiDiagnosticAction.bind(null, "conexao")} variant="secondary" size="sm">
            Verificar conexão (sem custo)
          </ActionButton>
          <ActionButton action={runAiDiagnosticAction.bind(null, "rapido")} variant="secondary" size="sm">
            Teste rápido
          </ActionButton>
          <ActionButton action={runAiDiagnosticAction.bind(null, "completo")} variant="secondary" size="sm">
            Teste completo com dados fictícios
          </ActionButton>
        </div>
        <p className="mt-2 text-[11px] text-dim">
          O teste completo usa uma pessoa fictícia e imagens geradas para o teste (nenhum dado real) e gasta cerca de 300 a 700 neurônios; pode rodar 3 vezes por dia.
        </p>

        <div className="mt-5">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-dim">Últimos diagnósticos</p>
          {status.recent.length === 0 ? (
            <p className="text-sm text-muted">Nenhum diagnóstico ainda.</p>
          ) : (
            <ul className="space-y-2" aria-label="Últimos diagnósticos da IA">
              {status.recent.map((d) => (
                <li key={d.id} className="rounded-xl border border-line">
                  <details>
                    <summary className="flex cursor-pointer list-none flex-wrap items-center gap-2 px-3 py-2 text-sm">
                      <Badge tone={d.ok ? "ok" : "danger"}>{d.ok ? "Aprovado" : "Com problema"}</Badge>
                      <span className="font-medium text-fg">{KIND_LABEL[d.kind] ?? d.kind}</span>
                      <span className="text-xs text-muted">
                        {fmt.format(d.createdAt)} · {d.source === "api" ? "rota de testes" : "painel"} · {n.format(d.neurons)} neurônios · {d.steps.filter((s) => s.ok).length}/{d.steps.length} etapas
                      </span>
                    </summary>
                    <ol className="divide-y divide-line border-t border-line">
                      {d.steps.map((s) => (
                        <li key={s.key} className="px-3 py-2 text-xs">
                          <p className="flex flex-wrap items-center gap-2">
                            <Badge tone={s.ok ? "ok" : "danger"}>{s.ok ? "OK" : "Falhou"}</Badge>
                            <span className="font-semibold text-fg">{s.label}</span>
                            {s.latencyMs !== undefined && <span className="text-dim">{n.format(s.latencyMs)} ms</span>}
                            {s.neurons ? <span className="text-dim">{n.format(s.neurons)} neurônios</span> : null}
                          </p>
                          <p className="mt-1 break-words leading-relaxed text-muted">{s.detail}</p>
                        </li>
                      ))}
                    </ol>
                  </details>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="mt-6 border-t border-line pt-4">
          {status.publicEnabled ? (
            <div className="flex flex-wrap items-center gap-3">
              <p className="text-sm text-muted">A IA externa está liberada para maiores de 18 anos que consentirem. Desligar volta todos ao modo básico na hora.</p>
              <ActionButton action={toggleFlag.bind(null, "ia_externa", false)} variant="secondary" size="sm">
                Desligar a IA externa
              </ActionButton>
            </div>
          ) : (
            <ActionForm action={enableExternalAi} className="space-y-2">
              <p className="text-sm font-semibold text-fg">Liberar para o público (só depois de resolver as pendências)</p>
              <p className="text-xs leading-relaxed text-muted">
                Só para adultos que consentirem; menores de 18 anos continuam sempre no modo básico. Antes de liberar: termos vigentes da Cloudflare, licença do Gemma 4, aviso de privacidade do
                app (LGPD, inclusive transferência internacional) e a aprovação dos documentos de proteção de dados.
              </p>
              <Checkbox name="termos" label="Revisei os termos vigentes da Cloudflare e eles permitem este uso." />
              <Checkbox name="licenca" label="Revisei a licença e a política de uso do modelo (Gemma 4)." />
              <Checkbox name="privacidade" label="A Política de Privacidade e o aviso de consentimento estão atualizados." />
              <Checkbox name="menores" label="Entendo que menores de 18 anos não usam a IA externa." />
              <Checkbox name="diagnostico" label="Rodei o teste completo com dados fictícios e conferi os resultados." />
              <Checkbox name="plano" label="Conferi no painel da Cloudflare que a conta não tem Workers Paid (só o plano gratuito)." />
              <Checkbox name="protecao_dados" label="Aprovei o RIPD, o registro das operações e o plano de incidentes (docs/protecao-de-dados), com a revisão jurídica." />
              <SubmitButton variant="secondary">Liberar a IA externa</SubmitButton>
            </ActionForm>
          )}
        </div>
      </CardBody>
    </Card>
  );
}
