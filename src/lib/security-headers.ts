/**
 * Security headers for every page and API response (set in the proxy).
 * Static files in /public get the same set from public/_headers.
 * No "server-only": the proxy imports this.
 */

const dev = process.env.NODE_ENV === "development";

function supabaseOrigins(): { https: string; wss: string } | null {
  try {
    const u = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!);
    return { https: u.origin, wss: `${u.protocol === "https:" ? "wss" : "ws"}://${u.host}` };
  } catch {
    return null;
  }
}

/**
 * A strict policy: scripts only run if they carry this request's nonce (Next.js adds it
 * to its own scripts). Inline style attributes are allowed because the UI library positions
 * menus and tooltips with them; styles can't run code.
 */
export function contentSecurityPolicy(nonce: string): string {
  const sb = supabaseOrigins();
  return [
    `default-src 'self'`,
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? ` 'unsafe-eval'` : ""}`,
    `style-src 'self' 'unsafe-inline'`,
    `img-src 'self' data: blob:${sb ? ` ${sb.https}` : ""}`,
    `font-src 'self'`,
    // Supabase Realtime (live job board) talks to the database over a websocket.
    `connect-src 'self'${sb ? ` ${sb.https} ${sb.wss}` : ""}${dev ? " ws: http://localhost:*" : ""}`,
    `worker-src 'self'`,
    `manifest-src 'self'`,
    `media-src 'none'`,
    `frame-src 'self'`,
    `object-src 'none'`,
    `base-uri 'none'`,
    `form-action 'self'`,
    `frame-ancestors 'none'`,
    // Only when the app itself is served over HTTPS (always, on the live site).
    ...(process.env.NEXT_PUBLIC_SITE_URL?.startsWith("https://") ? [`upgrade-insecure-requests`] : []),
  ].join("; ");
}

export const SECURITY_HEADERS: Record<string, string> = {
  // Two years, every subdomain of this address. Browsers only accept it over HTTPS.
  "Strict-Transport-Security": "max-age=63072000; includeSubDomains",
  "X-Frame-Options": "DENY",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy":
    "camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=(), bluetooth=(), hid=(), midi=(), magnetometer=(), gyroscope=(), accelerometer=(), display-capture=(), browsing-topics=()",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Resource-Policy": "same-origin",
  "X-Permitted-Cross-Domain-Policies": "none",
  "X-DNS-Prefetch-Control": "off",
  // The POS and customer invoices never belong in search results.
  "X-Robots-Tag": "noindex, nofollow, noarchive",
};
