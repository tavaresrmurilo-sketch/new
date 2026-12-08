import { test as base, expect } from "@playwright/test";

/**
 * `test` com uma verificação automática: qualquer erro não tratado na página
 * (inclusive erros de hidratação do React) reprova o teste.
 */
export const test = base.extend<{ failOnPageError: void }>({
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

export { expect };
