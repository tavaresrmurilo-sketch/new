import { test as base, expect, type Page, type Request } from "@playwright/test";
import { E2E } from "./env";

/**
 * `test` com uma verificação automática: qualquer erro não tratado na página
 * (inclusive erros de hidratação do React) reprova o teste.
 */
/**
 * Espera a página transmitida em partes (streaming) terminar de se montar: enquanto isso o React
 * guarda o conteúdo pronto num contêiner oculto (<div hidden id="S:…">) antes de colocá-lo no
 * lugar, e uma busca por texto nesse instante encontraria duas cópias. Quem usa o app não vê
 * diferença (a cópia fica oculta); é só para as verificações dos testes não pegarem esse instante.
 */
async function streamed(page: Page): Promise<void> {
  await page.waitForFunction(() => !document.querySelector('div[hidden][id^="S:"]'), undefined, { timeout: 30_000 }).catch(() => {});
}

/** No celular, os Ajustes mostram um índice e uma seção por vez: as verificações de tela passam por todas. */
export const SETTINGS_PATHS = [
  "/ajustes",
  ...["perfil", "aparencia", "objetivos", "rotina", "alimentacao", "marco", "notificacoes", "integracoes", "profissional", "assistente", "seguranca", "plano", "dados", "sobre"].map((id) => `/ajustes#${id}`),
];

export const test = base.extend<{ failOnPageError: void }>({
  page: async ({ page }, provide) => {
    const session = async () => (await page.context().cookies()).find((c) => c.name === "p27_session")?.value;
    const before = await session();
    const goto = page.goto.bind(page);
    const reload = page.reload.bind(page);
    page.goto = async (...args: Parameters<Page["goto"]>) => {
      const response = await goto(...args);
      await streamed(page);
      return response;
    };
    page.reload = async (...args: Parameters<Page["reload"]>) => {
      const response = await reload(...args);
      await streamed(page);
      return response;
    };
    await provide(page);
    // A verificação do painel troca o cookie da sessão (um cookie copiado antes deixa de valer): os
    // próximos testes, que partem da sessão salva, continuam com o novo.
    const after = await session();
    if (before && after && after !== before) await page.context().storageState({ path: E2E.storageState });
  },
  failOnPageError: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await use();
      expect(errors, "erros não tratados na página").toEqual([]);
    },
    { auto: true },
  ],
});

/**
 * Executa `trigger` e espera o servidor terminar todas as ações (Server Actions) que ele disparar
 * — um clique pode disparar mais de uma, como salvar o campo que perdeu o foco e depois a série.
 * A tela muda na hora (atualização otimista); recarregar antes das respostas mostraria o estado
 * anterior, algo que só aparece com a latência de um servidor de verdade.
 */
export async function serverAction(page: Page, trigger: () => Promise<unknown>): Promise<void> {
  const pending = new Set<Request>();
  const problems: string[] = [];
  let started = 0;
  // Ações do servidor e o salvamento das séries do treino, que tem um caminho próprio e leve.
  const isAction = (req: Request) => req.method() === "POST" && (Boolean(req.headers()["next-action"]) || new URL(req.url()).pathname === "/api/treino/series");
  const onRequest = (req: Request) => {
    if (!isAction(req)) return;
    pending.add(req);
    started++;
  };
  const onFinished = async (req: Request) => {
    if (!pending.has(req)) return;
    const status = (await req.response())?.status();
    if (status !== 200) problems.push(`HTTP ${status}`);
    pending.delete(req);
  };
  const onFailed = (req: Request) => {
    if (pending.delete(req)) problems.push(req.failure()?.errorText ?? "falhou");
  };
  page.on("request", onRequest);
  page.on("requestfinished", onFinished);
  page.on("requestfailed", onFailed);
  try {
    await trigger();
    const deadline = Date.now() + 30_000;
    let quietSince = 0;
    while (Date.now() < deadline) {
      if (started > 0 && pending.size === 0) {
        quietSince ||= Date.now();
        if (Date.now() - quietSince >= 500) break;
      } else quietSince = 0;
      await page.waitForTimeout(50);
    }
    expect(started, "a ação não chegou ao servidor").toBeGreaterThan(0);
    expect(pending.size, "ação ainda sem resposta do servidor").toBe(0);
    expect(problems, "respostas das ações no servidor").toEqual([]);
  } finally {
    page.off("request", onRequest);
    page.off("requestfinished", onFinished);
    page.off("requestfailed", onFailed);
  }
}

/**
 * Captura de tela opcional para evidências: só grava quando E2E_SCREENSHOTS aponta uma pasta
 * (ex.: E2E_SCREENSHOTS=/tmp/capturas). Nas execuções normais não faz nada.
 */
export async function snap(page: Page, name: string): Promise<void> {
  const dir = process.env.E2E_SCREENSHOTS;
  if (!dir) return;
  await page.waitForTimeout(400); // animações de abertura dos painéis
  await page.screenshot({ path: `${dir}/${test.info().project.name}-${name}.png` });
}

/**
 * Cadastro feito pelos testes: envia o segredo dos testes (E2E_OUTBOX_SECRET) num cabeçalho, para o
 * servidor reconhecer a conta de teste (e-mail @example.com) e não contar o cadastro no limite de
 * contas por rede. O cabeçalho só vai junto durante `action` (o próprio cadastro).
 */
export async function asAutomatedTest<T>(page: Page, action: () => Promise<T>): Promise<T> {
  if (!E2E.outboxSecret) return action();
  await page.setExtraHTTPHeaders({ "x-e2e-key": E2E.outboxSecret });
  try {
    return await action();
  } finally {
    await page.setExtraHTTPHeaders({});
  }
}

export { expect };
