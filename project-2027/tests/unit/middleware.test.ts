import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { config, middleware } from "@/middleware";

const ORIGIN = "https://app.teste";
function open(path: string, { session = false, referer }: { session?: boolean; referer?: string } = {}) {
  const headers = new Headers({ host: "app.teste" });
  if (session) headers.set("cookie", "p27_session=qualquer-valor");
  if (referer) headers.set("referer", referer);
  const response = middleware(new NextRequest(`${ORIGIN}${path}`, { headers }));
  const location = response.headers.get("location");
  return { response, to: location && location.replace(ORIGIN, "") };
}

describe("porta de entrada (src/middleware.ts)", () => {
  it("sem conta conectada, as telas do app levam a Entrar e guardam para onde a pessoa ia", () => {
    expect(open("/treino?dia=2").to).toBe("/entrar?next=%2Ftreino%3Fdia%3D2");
    expect(open("/hoje").to).toBe("/entrar");
    expect(open("/admin").to).toBe("/entrar?next=%2Fadmin");
    // Um nome parecido com o de uma página pública não abre a porta.
    expect(open("/entrar-aqui").to).toBe("/entrar?next=%2Fentrar-aqui");
  });

  it("as páginas públicas abrem sem conta", () => {
    for (const path of ["/", "/entrar", "/cadastro", "/privacidade", "/termos", "/recuperar-senha", "/convite/ABC123", "/responsavel/confirmar"]) {
      expect(open(path).to, path).toBeNull();
    }
  });

  it("abrir o endereço do app já conectado leva direto para Hoje, sem ligar o servidor para isso", () => {
    const { response, to } = open("/?utm=x", { session: true });
    expect([response.status, to]).toEqual([307, "/hoje"]);
    expect(open("/", { session: true, referer: "https://outro.teste/" }).to).toBe("/hoje");
    expect(open("/", { session: true, referer: "endereço torto" }).to).toBe("/hoje");
    // De dentro do site, a página inicial decide: com a sessão vencida, a pessoa consegue vê-la.
    expect(open("/", { session: true, referer: `${ORIGIN}/entrar` }).to).toBeNull();
  });

  it("cada página sai com a própria política de segurança", () => {
    const policy = (path: string) => open(path, { session: true }).response.headers.get("content-security-policy")!;
    const [a, b] = [policy("/hoje"), policy("/hoje")];
    const nonce = (csp: string) => csp.match(/'nonce-([^']{20,})'/)![1]!;
    expect(nonce(a)).not.toBe(nonce(b));
    for (const csp of [a, policy("/entrar")]) {
      const scripts = csp.split("; ").find((d) => d.startsWith("script-src"))!;
      expect(scripts).toContain("'strict-dynamic'");
      expect(scripts).not.toMatch(/unsafe|\*|https?:/);
      expect(csp).toContain("frame-ancestors 'none'");
      expect(csp).toContain("object-src 'none'");
      expect(csp).toContain("upgrade-insecure-requests");
    }
    // A página recebe o mesmo valor que vai no cabeçalho; sem isso, nenhum script dela rodaria.
    const { response } = open("/hoje", { session: true });
    expect(response.headers.get("x-middleware-request-x-nonce")).toBe(nonce(response.headers.get("content-security-policy")!));
  });

  // Nesses pedidos, quem confere a sessão é cada tela e cada ação (seguranca.test.ts).
  it("fica de fora quando o app, já aberto, pede só dados: trocar de tela e salvar um registro", () => {
    expect(config.matcher[0]!.missing.map((m) => m.key)).toEqual(["rsc", "next-action", "next-router-prefetch", "purpose"]);
  });

  it("passa por todas as telas e deixa de fora só os arquivos públicos", () => {
    const rule = new RegExp(`^${config.matcher[0]!.source}$`);
    for (const path of ["/", "/hoje", "/treino/sessao/1", "/admin", "/admin/pessoas", "/ajustes", "/familia", "/entrar", "/instrutor/abc"]) expect(rule.test(path), path).toBe(true);
    for (const path of ["/sw.js", "/abertura/hoje.html", "/abertura/pronta", "/icons/splash/a.png", "/apple-touch-icon-precomposed.png", "/manifest.webmanifest", "/_next/static/a.js", "/api/cron/daily"]) expect(rule.test(path), path).toBe(false);
  });
});
