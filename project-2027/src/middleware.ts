import { NextResponse, type NextRequest } from "next/server";

/*
 * Por que `middleware.ts` e não `proxy.ts`: o Next 16 renomeou o arquivo, mas o novo nome só roda no Node.js, que
 * na hospedagem é uma função à parte e leva ~0,5 s para ligar quando o app ficou parado, em toda abertura "fria".
 * Este só confere se há um cookie e monta cabeçalhos: roda no ambiente leve (edge), numa função sete vezes menor. É o
 * caminho indicado pela documentação do Next para quem precisa do edge; o aviso de "deprecated" no build é esperado.
 */

const SESSION_COOKIE = "p27_session";

/** Rotas acessíveis sem login. */
const PUBLIC_PREFIXES = [
  "/entrar",
  "/cadastro",
  "/offline",
  "/instrutor",
  "/privacidade",
  "/termos",
  "/recuperar-senha",
  "/redefinir-senha",
  "/verificar-email",
  "/responsavel",
  "/convite",
];

function isPublic(pathname: string): boolean {
  return PUBLIC_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

function buildCsp(nonce: string, https: boolean): string {
  const isDev = process.env.NODE_ENV === "development";
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`,
    // Atributos style inline (gráficos e animações) exigem 'unsafe-inline' em style-src.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' blob: data:",
    "font-src 'self'",
    `connect-src 'self'${isDev ? " ws:" : ""}`,
    "worker-src 'self'",
    "manifest-src 'self'",
    "media-src 'self' data:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self' https://accounts.google.com",
    "frame-ancestors 'none'",
    ...(https ? ["upgrade-insecure-requests"] : []),
  ].join("; ");
}

/** A página veio de um link do próprio site? (ex.: de "Entrar" para a página inicial) */
function fromThisSite(request: NextRequest): boolean {
  const referer = request.headers.get("referer");
  if (!referer) return false;
  try {
    return new URL(referer).host === request.headers.get("host");
  } catch {
    return false;
  }
}

export function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  // Abrir o endereço do app já conectado: direto para Hoje, sem ligar o servidor e o banco só para descobrir isso.
  // Se a sessão tiver acabado, a tela Hoje manda entrar de novo. Vindo de dentro do site, a página inicial decide.
  if (pathname === "/" && request.cookies.has(SESSION_COOKIE) && !fromThisSite(request)) {
    const url = request.nextUrl.clone();
    url.pathname = "/hoje";
    url.search = "";
    return NextResponse.redirect(url);
  }

  if (!isPublic(pathname) && pathname !== "/" && !request.cookies.has(SESSION_COOKIE)) {
    const url = request.nextUrl.clone();
    url.pathname = "/entrar";
    url.search = "";
    if (pathname !== "/hoje") url.searchParams.set("next", `${pathname}${search}`);
    return NextResponse.redirect(url);
  }

  const nonce = btoa(crypto.randomUUID());
  const https =
    request.nextUrl.protocol === "https:" || request.headers.get("x-forwarded-proto") === "https";
  const csp = buildCsp(nonce, https);

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

export const config = {
  matcher: [
    {
      source:
        // Arquivos públicos ficam fora do middleware, inclusive os de verificação de propriedade do
        // Google Search Console (google + código + .html, em public/), que não podem redirecionar.
        "/((?!api|_next/static|_next/image|favicon.ico|sw.js|offline.html|icons/|landing/|fonts/|ocr/|manifest.webmanifest|robots.txt|sitemap.xml|abertura|google[0-9a-f]+\\.html|apple-touch-icon|apple-icon|icon).*)",
      // Só quem recebe um documento precisa dos cabeçalhos montados aqui. Trocar de tela e salvar um registro com o app já
      // aberto devolvem dados, não uma página: a própria tela confere a sessão, e cada passagem por aqui contaria como
      // mais uma chamada na hospedagem. O navegador não deixa um link ou formulário de fora mandar estes cabeçalhos.
      missing: [
        { type: "header", key: "rsc" },
        { type: "header", key: "next-action" },
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
