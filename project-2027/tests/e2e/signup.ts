import type { Page } from "@playwright/test";
import { birthDateForAge, E2E } from "./env";
import { asAutomatedTest, expect } from "./fixtures";
import { codeFromInbox } from "./mail";

/**
 * Cadastro pelo código enviado ao e-mail (lido da caixa de saída de testes): e-mail → código →
 * data de nascimento e aceites. `start` = página inicial do fluxo (null: já está nela).
 */
export async function signUpWithCode(page: Page, opts: { email: string; age: number; guardianEmail?: string; start?: string | null }): Promise<void> {
  if (opts.start !== null) await page.goto(opts.start ?? "/cadastro");
  await page.fill("#email", opts.email);
  await asAutomatedTest(page, async () => {
    await page.getByRole("button", { name: "Criar conta com e-mail" }).click();
    await expect(page.getByRole("heading", { name: "Digite o código" })).toBeVisible();
  });
  await page.fill("#code", await codeFromInbox(page.request, opts.email));
  await page.waitForURL("**/cadastro/concluir");
  if (E2E.remote && E2E.signupCode) await page.fill("#code", E2E.signupCode);
  await page.fill("#birthDate", birthDateForAge(opts.age));
  if (opts.guardianEmail) {
    await page.fill("#guardianEmail", opts.guardianEmail);
    await page.check("#guardianConsent");
  }
  await page.check("#acceptTerms");
  await page.check("#healthConsent");
  await asAutomatedTest(page, async () => {
    await page.getByRole("button", { name: "Criar minha conta" }).click();
    await page.waitForURL(/\/hoje/);
  });
}

/** Quem já tem conta: só o e-mail e o código. `previous` = código anterior (para não reaproveitar). */
export async function logInWithCode(page: Page, email: string, previous?: string): Promise<string> {
  await page.goto("/entrar");
  await page.fill("#email", email);
  await asAutomatedTest(page, async () => {
    await page.getByRole("button", { name: "Receber código de acesso" }).click();
    await expect(page.getByRole("heading", { name: "Digite o código" })).toBeVisible();
  });
  const code = await codeFromInbox(page.request, email, 20_000, previous);
  await page.fill("#code", code);
  await page.waitForURL(/\/hoje/);
  return code;
}
