import "server-only";

/**
 * Server-side configuration. Values are read lazily so a missing optional key
 * (e.g. Resend in development) only matters when that feature is used.
 * Nothing in here is ever sent to the browser.
 */
function required(name: string): string {
  const v = process.env[name];
  if (!v) {
    throw new Error(
      `Missing environment variable ${name}. Copy .env.example to .env.local and fill it in.`,
    );
  }
  return v;
}

export const env = {
  get supabaseUrl() {
    return required("NEXT_PUBLIC_SUPABASE_URL");
  },
  get supabaseAnonKey() {
    return required("NEXT_PUBLIC_SUPABASE_ANON_KEY");
  },
  get supabaseServiceRoleKey() {
    return required("SUPABASE_SERVICE_ROLE_KEY");
  },
  /** 32+ random chars. Signs 2FA cookies and hashes one-time codes. */
  get authSecret() {
    const v = required("AUTH_SECRET");
    if (v.length < 32) throw new Error("AUTH_SECRET must be at least 32 characters long.");
    return v;
  },
  get resendApiKey() {
    return process.env.RESEND_API_KEY || null;
  },
  get emailFrom() {
    return process.env.EMAIL_FROM || "The Auto Surgeon <onboarding@resend.dev>";
  },
  get siteUrl() {
    return (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "");
  },
  get isProduction() {
    return process.env.NODE_ENV === "production";
  },
};
