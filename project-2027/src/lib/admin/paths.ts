/** Só caminhos do próprio painel (nunca um endereço externo nem a tela de verificação de novo). */
export function safeAdminPath(raw: unknown): string {
  const next = String(raw ?? "");
  return /^\/admin(\/[\w-]+)*$/.test(next) && !next.startsWith("/admin/verificar") ? next : "/admin";
}
