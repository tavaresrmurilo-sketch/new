/** Copia para a área de transferência. false = o navegador não deixou (a pessoa copia à mão). */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
