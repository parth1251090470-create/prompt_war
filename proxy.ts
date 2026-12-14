import { NextResponse, type NextRequest } from "next/server";

/**
 * Builds the page Content-Security-Policy for one request.
 *
 * Scripts need a per-request nonce ('strict-dynamic' lets those scripts load the
 * app's chunks), so no inline or injected script can run. In production, <style>
 * elements need the nonce too; only `style` attributes are allowed inline (React uses
 * them for chart widths; they cannot run code).
 * In development React needs 'unsafe-eval' to rebuild server error stacks, and the dev
 * server injects un-nonced styles for hot reloading, so styles stay 'unsafe-inline'.
 */
export function buildContentSecurityPolicy(nonce: string, isDev: boolean): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`,
    ...(isDev
      ? ["style-src 'self' 'unsafe-inline'"]
      : [`style-src 'self' 'nonce-${nonce}'`, "style-src-attr 'unsafe-inline'"]),
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "connect-src 'self'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
  ].join("; ");
}

/** Gives every page request a fresh nonce and the matching Content Security Policy. */
export function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const csp = buildContentSecurityPolicy(nonce, process.env.NODE_ENV === "development");

  // Next.js reads the nonce from the request's CSP header and applies it to its scripts.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

/** Pages only: API routes and static assets have their own headers. */
export const config = {
  matcher: [
    {
      // Pages only. Everything under /_next/ is skipped: static assets need no page CSP,
      // and running on the dev server's HMR WebSocket (/_next/hmr) breaks its handshake,
      // which stops the page from hydrating in `next dev`.
      source: "/((?!api|_next/|favicon.ico).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
