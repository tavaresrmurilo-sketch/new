import { Client } from "pg";
import { LIMITS } from "../../src/lib/limits";
import { E2E } from "./env";
import { expect, test } from "./fixtures";
import { codeFromInbox, linkFromInbox } from "./mail";
import { logInWithCode, signUpWithCode } from "./signup";

// Conta separada da principal, sem sessão salva.
test.use({ storageState: { cookies: [], origins: [] } });

test.describe("Conta: código de acesso, senha opcional e sessões", () => {
  test("cadastro por código → senha opcional → entra por código e por senha → nova senha → sair de todos → excluir", async ({ page }) => {
    test.setTimeout(150_000);
    await page.goto("/entrar");
    test.skip((await page.getByRole("button", { name: "Receber código de acesso" }).count()) === 0, "Servidor sem envio de e-mails.");

    const email = `recuperacao.${Date.now().toString(36)}@example.com`;
    const startedAt = Date.now();
    await signUpWithCode(page, { email, age: 28 });
    const firstCode = await codeFromInbox(page.request, email);

    // Senha é opcional: dá para criar uma em Ajustes › Segurança.
    await page.goto("/ajustes#seguranca");
    await page.fill("#pw-next", "conta-2027-abc");
    await page.fill("#pw-confirm", "conta-2027-abc");
    await page.getByRole("button", { name: "Criar senha" }).click();
    await expect(page.locator("[data-sonner-toast]").getByText(/Senha (criada|definida|alterada|salva)/i)).toBeVisible();

    // Sai e volta só com e-mail e código (o próximo código pode ser pedido 45 s depois do anterior).
    await page.getByRole("button", { name: "Sair deste aparelho" }).click();
    await page.waitForURL(/\/entrar/);
    await page.waitForTimeout(Math.max(0, 47_000 - (Date.now() - startedAt)));
    await logInWithCode(page, email, firstCode);

    // Também entra pela senha, em "Prefere entrar com a sua senha?". Sair apaga o que a conta deixou no aparelho.
    await page.goto("/ajustes#seguranca");
    await page.evaluate(() => localStorage.setItem("p27-importacao:teste", "rascunho"));
    await page.getByRole("button", { name: "Sair deste aparelho" }).click();
    await page.waitForURL(/\/entrar/);
    expect(await page.evaluate(() => localStorage.getItem("p27-importacao:teste"))).toBeNull();
    await page.getByText("Prefere entrar com a sua senha?").click();
    await page.fill("#senha-email", email);
    await page.fill("#senha-password", "senha-errada-1");
    await page.getByRole("button", { name: "Entrar", exact: true }).click();
    await expect(page.getByText("E-mail ou senha incorretos.")).toBeVisible();
    await page.fill("#senha-password", "conta-2027-abc");
    await page.getByRole("button", { name: "Entrar", exact: true }).click();
    await page.waitForURL(/\/hoje/);

    // Esqueci a senha: link por e-mail → nova senha.
    await page.goto("/ajustes#seguranca");
    await page.getByRole("button", { name: "Sair deste aparelho" }).click();
    await page.waitForURL(/\/entrar/);
    await page.goto("/recuperar-senha");
    await page.fill("#email", email);
    await page.getByRole("button", { name: "Enviar link" }).click();
    await expect(page.getByRole("status").getByText(/Se houver uma conta com este e-mail/)).toBeVisible();
    await page.goto(await linkFromInbox(page.request, email, "/redefinir-senha"));
    await page.fill("#password", "nova-2027-xyz");
    await page.fill("#confirm", "nova-2027-xyz");
    await page.getByRole("button", { name: "Salvar nova senha" }).click();
    await page.waitForURL(/\/hoje/);
    await expect(page.locator("[data-sonner-toast]").getByText(/Senha alterada/)).toBeVisible();

    // Sair de todos os aparelhos encerra a sessão atual também.
    await page.goto("/ajustes#seguranca");
    await page.getByRole("button", { name: "Sair de todos os aparelhos" }).click();
    await page.waitForURL(/\/entrar/);
    await page.goto("/hoje");
    await expect(page).toHaveURL(/\/entrar/);

    // Exclusão definitiva (com senha criada, ela é pedida).
    await page.getByText("Prefere entrar com a sua senha?").click();
    await page.fill("#senha-email", email);
    await page.fill("#senha-password", "nova-2027-xyz");
    await page.getByRole("button", { name: "Entrar", exact: true }).click();
    await page.waitForURL(/\/hoje/);
    await page.goto("/ajustes#dados");
    await page.locator("summary", { hasText: "Excluir conta" }).click();
    await page.fill("#del-confirm", "EXCLUIR");
    await page.fill("#del-password", "nova-2027-xyz");
    page.once("dialog", (dialog) => dialog.accept());
    await page.getByRole("button", { name: "Excluir minha conta" }).click();
    await expect(page).toHaveURL(/conta=excluida/);
  });

  test("aparelho aberto há dias: criar senha e excluir a conta pedem o código do e-mail", async ({ page }) => {
    test.skip(E2E.remote, "Muda a data do login direto no banco de testes.");
    const email = `aparelho.aberto.${Date.now().toString(36)}@example.com`;
    await signUpWithCode(page, { email, age: 41 });
    const db = new Client({ connectionString: E2E.databaseUrl });
    await db.connect();
    try {
      // Logo depois de entrar, nenhum código é pedido.
      await page.goto("/ajustes#seguranca");
      await expect(page.locator("#pw-next")).toBeVisible();
      await expect(page.locator("#pw-code")).toHaveCount(0);
      await db.query("update sessions set created_at = now() - interval '3 days' where user_id = (select id from users where email = $1)", [email]);
      await page.reload();

      const password = page.locator("form", { has: page.locator("#pw-code") });
      await page.fill("#pw-next", "conta-2027-abc");
      await page.fill("#pw-confirm", "conta-2027-abc");
      await page.fill("#pw-code", "000000");
      await page.getByRole("button", { name: "Criar senha" }).click();
      await expect(page.locator("[data-sonner-toast]").getByText(/Peça um novo/)).toBeVisible();
      await password.getByRole("button", { name: "Enviar código" }).click();
      await expect(page.locator("[data-sonner-toast]").getByText(/Enviamos um código/)).toBeVisible();
      const code = await codeFromInbox(page.request, email, 20_000, undefined, /confirmar a mudança/);

      // O mesmo código serve para uma mudança só: usado para criar a senha, não exclui a conta.
      await page.fill("#pw-next", "conta-2027-abc");
      await page.fill("#pw-confirm", "conta-2027-abc");
      await page.fill("#pw-code", code);
      await page.getByRole("button", { name: "Criar senha" }).click();
      await expect(page.locator("[data-sonner-toast]").getByText(/Senha (criada|definida|alterada|salva)/i)).toBeVisible();

      // Sem senha de novo (como quem só usa código): a exclusão mostra o próprio campo de código.
      await db.query("update users set password_set = false where email = $1", [email]);
      await db.query("update sessions set created_at = now() - interval '3 days' where user_id = (select id from users where email = $1)", [email]);
      await page.goto("/ajustes#dados");
      await page.reload();
      await page.locator("summary", { hasText: "Excluir conta" }).click();
      await page.fill("#del-confirm", "EXCLUIR");
      await page.fill("#del-email", email);
      await page.fill("#del-code", code);
      page.once("dialog", (dialog) => dialog.accept());
      await page.getByRole("button", { name: "Excluir minha conta" }).click();
      await expect(page.locator("[data-sonner-toast]").last()).toBeVisible();
      await expect(page).toHaveURL(/\/ajustes/);
      expect((await db.query("select 1 from users where email = $1", [email])).rowCount).toBe(1);
    } finally {
      await db.end();
    }
  });

  test("e-mail que outra pessoa usou antes: quem prova o e-mail fica com a conta, sem os acessos antigos", async ({ page }) => {
    test.skip(E2E.remote, "Prepara a conta direto no banco de testes.");
    const email = `acesso.renovado.${Date.now().toString(36)}@example.com`;
    await signUpWithCode(page, { email, age: 37 });
    const first = await codeFromInbox(page.request, email);
    const db = new Client({ connectionString: E2E.databaseUrl });
    await db.connect();
    try {
      // Conta em uso, com senha, cujo e-mail nunca foi confirmado (como as criadas antes do código).
      await db.query("update users set email_verified_at = null, password_set = true where email = $1", [email]);
      await db.query("update login_codes set created_at = created_at - interval '2 minutes'");
      await page.context().clearCookies();
      await logInWithCode(page, email, first);
      await expect(page).toHaveURL(/acesso=renovado|\/hoje$/);
      await expect(page.locator("[data-sonner-toast]").getByText(/a senha antiga e os outros aparelhos desta conta foram desligados/)).toBeVisible();
      const { rows } = await db.query("select password_set, email_verified_at is not null as verified, (select count(*)::int from sessions where user_id = users.id) as sessions from users where email = $1", [email]);
      expect(rows).toEqual([{ password_set: false, verified: true, sessions: 1 }]);
    } finally {
      await db.end();
    }
  });

  test("conta que chega ao limite diário de alterações recebe uma explicação, e depois volta ao normal", async ({ page }) => {
    test.skip(E2E.remote, "Prepara o limite direto no banco de testes.");
    const email = `limite.diario.${Date.now().toString(36)}@example.com`;
    await signUpWithCode(page, { email, age: 33 });
    const db = new Client({ connectionString: E2E.databaseUrl });
    await db.connect();
    const setUsed = (n: number) =>
      db.query("insert into action_quota (user_id, date, count) select id, (now() at time zone 'utc')::date, $2 from users where email = $1 on conflict (user_id) do update set date = excluded.date, count = excluded.count", [email, n]);
    const addTask = async (title: string) => {
      await page.goto("/agenda/tarefas");
      await page.getByRole("button", { name: "Nova", exact: true }).click();
      const sheet = page.getByRole("dialog");
      await sheet.locator("#task-title").fill(title);
      await sheet.getByRole("button", { name: "Adicionar tarefa" }).click();
    };
    try {
      await setUsed(LIMITS.actionsPerDay);
      await addTask("Tarefa além do limite");
      await expect(page.getByRole("heading", { name: "Muitas alterações hoje" })).toBeVisible();
      await expect(page.getByText("O que já estava salvo continua salvo")).toBeVisible();
      await setUsed(0);
      await addTask("Tarefa de amanhã");
      await expect(page.getByText("Tarefa de amanhã").first()).toBeVisible();
      await expect(page.getByText("Tarefa além do limite")).toHaveCount(0);
    } finally {
      await db.end();
    }
  });
});
