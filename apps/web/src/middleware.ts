import { NextResponse, type NextRequest } from "next/server";

/**
 * CSP com nonce por requisição.
 *
 * - `strict-dynamic` libera apenas scripts carregados por scripts confiáveis
 *   (é assim que o Next injeta os próprios bundles e o hcaptcha).
 * - Em desenvolvimento liberamos `unsafe-eval` e websockets (HMR).
 * - O nonce vai no header `x-nonce` para o layout aplicar no script inline
 *   do tema; o Next também lê o CSP do request para noncear seus scripts.
 */
export function middleware(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const isDev = process.env.NODE_ENV !== "production";

  const csp = [
    "default-src 'self'",
    "base-uri 'none'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' https://js.hcaptcha.com${
      isDev ? " 'unsafe-eval'" : ""
    }`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src 'self' https://api.hcaptcha.com https://hcaptcha.com${
      isDev ? " ws: wss:" : ""
    }`,
    "frame-src https://js.hcaptcha.com https://newassets.hcaptcha.com https://hcaptcha.com",
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    ...(isDev ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

export const config = {
  // Fora do matcher: o proxy /api (a API aplica os próprios headers) e assets.
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico).*)"],
};
