import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { checkMfaCookie } from "@/lib/auth/mfa-cookie";
import { MFA_COOKIE } from "@/lib/auth/constants";
import { INVOICE_TOKEN, invoiceOrigin, mainSiteUrl } from "@/lib/hosts";
import { contentSecurityPolicy, SECURITY_HEADERS } from "@/lib/security-headers";

/** Routes that authenticate themselves (signature / secret), not by session. */
const SELF_AUTHENTICATED = ["/api/webhooks/", "/api/cron/"];
/** App files that need no sign-in (the install manifest and icons). */
const PUBLIC_FILES = new Set(["/manifest.webmanifest", "/icon.png", "/apple-icon.png", "/favicon.ico"]);
/** /<token> or /<token>/pdf on the invoice address; /i/<token>… on the staff address. */
const INVOICE_PATH = /^\/([0-9a-f-]{36})(\/pdf)?\/?$/i;
const LEGACY_INVOICE_PATH = /^\/i\/([0-9a-f-]{36})(\/pdf)?\/?$/i;

export async function proxy(request: NextRequest) {
  const nonce = btoa(crypto.randomUUID());
  const csp = contentSecurityPolicy(nonce);
  const res = await route(request, nonce, csp);
  return secure(res, csp);
}

async function route(request: NextRequest, nonce: string, csp: string): Promise<NextResponse> {
  const { pathname, search } = request.nextUrl;
  const invoiceHost = invoiceOrigin() ? new URL(invoiceOrigin()!).host : null;
  const host = request.headers.get("host");

  /** Pass the request on with the nonce (Next.js reads it from the CSP header) and no spoofable flags. */
  const forward = (extra?: Record<string, string>, rewriteTo?: URL) => {
    const headers = new Headers(request.headers);
    headers.delete("x-public-invoice");
    headers.set("x-nonce", nonce);
    headers.set("content-security-policy", csp);
    for (const [k, v] of Object.entries(extra ?? {})) headers.set(k, v);
    return rewriteTo ? NextResponse.rewrite(rewriteTo, { request: { headers } }) : NextResponse.next({ request: { headers } });
  };

  // ---- invoice.… : customers only. Invoice pages and nothing else. ----------
  if (invoiceHost && host === invoiceHost) {
    if (request.method !== "GET" && request.method !== "HEAD") {
      return new NextResponse(null, { status: 405, headers: { Allow: "GET, HEAD" } }) as NextResponse;
    }
    if (PUBLIC_FILES.has(pathname)) return forward();
    const m = INVOICE_PATH.exec(pathname);
    if (!m || !INVOICE_TOKEN.test(m[1])) return NextResponse.redirect(mainSiteUrl(), 302);
    const url = request.nextUrl.clone();
    url.pathname = `/i/${m[1].toLowerCase()}${m[2] ? "/pdf" : ""}`;
    return forward({ "x-public-invoice": "1" }, url);
  }

  // ---- Old customer links on the staff address: send them to invoice.… -----
  const legacy = LEGACY_INVOICE_PATH.exec(pathname);
  if (legacy) {
    if (invoiceHost) return NextResponse.redirect(`${invoiceOrigin()}/${legacy[1].toLowerCase()}${legacy[2] ? "/pdf" : ""}${search}`, 301);
    // Local development: invoices live here at /i/<token>.
    return forward({ "x-public-invoice": "1" });
  }
  if (pathname.startsWith("/i/")) return NextResponse.redirect(mainSiteUrl(), 302);

  if (SELF_AUTHENTICATED.some((p) => pathname.startsWith(p)) || PUBLIC_FILES.has(pathname)) return forward();

  // ---- Staff pages: signed in and past the emailed code. -------------------
  let response = forward();
  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookieOptions: { secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/" },
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = forward();
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  // Refreshes the session if needed and verifies the JWT.
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims as { session_id?: string } | undefined;

  const redirectTo = (path: string) => {
    const url = request.nextUrl.clone();
    url.pathname = path;
    url.search = "";
    if (path === "/login" && pathname !== "/" && !pathname.startsWith("/login")) {
      url.searchParams.set("next", pathname + search);
    }
    const res = NextResponse.redirect(url);
    response.cookies.getAll().forEach((c) => res.cookies.set(c));
    return res;
  };

  const isLogin = pathname === "/login";
  const isVerify = pathname === "/login/verify";

  if (!claims) {
    return isLogin ? response : redirectTo("/login");
  }

  const mfa = await checkMfaCookie(request.cookies.get(MFA_COOKIE)?.value, claims.session_id, process.env.AUTH_SECRET ?? "");
  const verified = mfa === "ok";

  if (!verified) {
    // Shows in Cloudflare → Worker → Observability, to explain an unexpected "enter your code" screen.
    if (!isLogin && !isVerify) console.warn(`[auth] asking for the email code again: ${mfa} (${pathname})`);
    return isLogin || isVerify ? response : redirectTo("/login/verify");
  }
  if (isLogin || isVerify) return redirectTo("/");
  return response;
}

function secure(res: NextResponse, csp: string) {
  res.headers.set("Content-Security-Policy", csp);
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) res.headers.set(k, v);
  return res;
}

export const config = {
  matcher: [
    // Everything except build output and the static files in /public (Cloudflare serves
    // those itself, with the headers in public/_headers).
    "/((?!_next/static|_next/image|brand/|icons/|robots.txt|sw.js|offline.html|offline.js|_headers).*)",
  ],
};
