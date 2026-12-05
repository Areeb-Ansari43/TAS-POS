import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { verifyMfaCookie } from "@/lib/auth/mfa-cookie";
import { MFA_COOKIE } from "@/lib/auth/constants";

/** Routes that authenticate themselves (signature / secret), not by session. */
const SELF_AUTHENTICATED = ["/api/webhooks/", "/api/cron/"];

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (SELF_AUTHENTICATED.some((p) => pathname.startsWith(p))) return NextResponse.next();

  let response = NextResponse.next({ request });
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    },
  );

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

  const verified = await verifyMfaCookie(
    request.cookies.get(MFA_COOKIE)?.value,
    claims.session_id,
    process.env.AUTH_SECRET ?? "",
  );

  if (!verified) {
    return isLogin || isVerify ? response : redirectTo("/login/verify");
  }
  if (isLogin || isVerify) return redirectTo("/");
  return response;
}

export const config = {
  matcher: [
    // Everything except Next internals and static brand/icon files.
    "/((?!_next/static|_next/image|i/|brand/|icons/|icon.png|apple-icon.png|favicon.ico|robots.txt|manifest.webmanifest|sw.js|offline.html|_headers).*)",
  ],
};
