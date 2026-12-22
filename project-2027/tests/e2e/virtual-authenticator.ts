import type { Page } from "@playwright/test";

/**
 * Autenticador virtual do Chrome (protocolo WebAuthn do DevTools): simula o Face ID, a digital ou o
 * Windows Hello deste "aparelho", sem hardware. NÃO substitui o teste num aparelho físico: não mostra
 * a tela do sistema nem usa iCloud, Google ou Samsung Pass de verdade.
 */
export async function virtualAuthenticator(page: Page, options: { synced?: boolean } = {}) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable", { enableUI: false });
  const { authenticatorId } = await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      ctap2Version: "ctap2_1",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
      defaultBackupEligibility: options.synced ?? false,
      defaultBackupState: options.synced ?? false,
    },
  });
  return {
    /** false = a biometria não reconheceu a pessoa (ou ela cancelou). */
    setUserVerified: (isUserVerified: boolean) => cdp.send("WebAuthn.setUserVerified", { authenticatorId, isUserVerified }),
    credentials: async () => (await cdp.send("WebAuthn.getCredentials", { authenticatorId })).credentials,
  };
}
