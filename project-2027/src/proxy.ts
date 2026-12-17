import { NextResponse, type NextRequest } from "next/server";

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
  "/confirme-seu-email",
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

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  if (!isPublic(pathname) && pathname !== "/" && !request.cookies.has(SESSION_COOKIE)) {
    const url = request.nextUrl.clone();
    url.pathname = "/entrar";
    url.search = "";
    if (pathname !== "/hoje") url.searchParams.set("next", `${pathname}${search}`);
    return NextResponse.redirect(url);
  }

  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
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
        "/((?!api|_next/static|_next/image|favicon.ico|sw.js|offline.html|icons/|landing/|ocr/|manifest.webmanifest|robots.txt|sitemap.xml|google[0-9a-f]+\\.html|apple-icon|icon).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
