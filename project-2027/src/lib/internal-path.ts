const HERE = "https://app.invalid";

/**
 * Caminho dentro do app pedido por quem abriu a página (o "next" do login) ou escrito pela IA.
 *
 * Olhar só o começo do texto não basta: o navegador ignora tabulações, troca "\" por "/" e resolve
 * "/./", então "/<tab>/site.com" e "/.//site.com" abrem outro site. O endereço é interpretado como o
 * navegador faz, e só passa se continuar no app.
 */
export function internalPath(path: unknown): string | null {
  if (typeof path !== "string" || path.length > 500 || !path.startsWith("/") || /[\\\s\u0000-\u001f\u007f]/.test(path)) return null;
  try {
    const url = new URL(path, HERE);
    return url.origin === HERE && !url.pathname.includes("//") ? `${url.pathname}${url.search}${url.hash}` : null;
  } catch {
    return null;
  }
}
