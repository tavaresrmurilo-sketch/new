import type { Page } from "@playwright/test";
import { E2E } from "./env";
import { virtualAuthenticator } from "./virtual-authenticator";

/**
 * Conta de testes: primeira administradora (se ainda não houver) e verificada pelo token do servidor.
 * Devolve true se foi esta página que cadastrou o aparelho (e portanto consegue confirmar a identidade).
 */
export async function openPanelAsOwner(page: Page): Promise<boolean> {
  await page.goto("/admin/ativar");
  if (await page.locator("#adm-token").count()) {
    await page.fill("#adm-token", E2E.adminToken);
    await page.getByRole("button", { name: "Ativar administração" }).click();
    await page.waitForURL(/\/admin\/seguranca$/);
  }
  await page.goto("/admin/verificar?confirmar=1&next=/admin");
  if (page.url().includes("/admin/verificar")) {
    const lost = page.getByText("Perdi os aparelhos e os códigos");
    if (await lost.count()) await lost.click();
    await page.fill("#server-token", E2E.adminToken);
    await page.getByRole("button", { name: "Confirmar com o token" }).click();
    await page.waitForURL(/\/admin(\/seguranca)?$/);
  }
  if (page.url().endsWith("/admin/seguranca")) {
    await virtualAuthenticator(page);
    await page.reload();
    await page.getByRole("button", { name: "Cadastrar este aparelho" }).click();
    await page.getByRole("button", { name: "Guardei os códigos: ir para o painel" }).click();
    await page.waitForURL(/\/admin$/);
    return true;
  }
  return false;
}
