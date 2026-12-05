import "server-only";

/**
 * Server-side configuration. Values are read lazily so a missing optional key
 * (e.g. Resend in development) only matters when that feature is used.
 * Nothing in here is ever sent to the browser.
 */
/** A setting the server needs is missing or wrong. Its message is safe to show (names only, never values). */
export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigError";
  }
}

function required(name: string, value: string | undefined = process.env[name]): string {
  const v = value;
  if (!v) {
    throw new ConfigError(
      `The server setting ${name} is missing. ${
        name.startsWith("NEXT_PUBLIC_")
          ? "Add it in Cloudflare under Settings → Build → Variables and secrets, then retry the build"
          : "Add it in Cloudflare under Settings → Variables and Secrets"
      } (or in .env.local when running locally).`,
    );
  }
  return v;
}

export const env = {
  get supabaseUrl() {
    // NEXT_PUBLIC_* must be read with a literal name so Next builds the value in:
    // on Cloudflare they're only available while the app is being built.
    return required("NEXT_PUBLIC_SUPABASE_URL", process.env.NEXT_PUBLIC_SUPABASE_URL);
  },
  get supabaseAnonKey() {
    return required("NEXT_PUBLIC_SUPABASE_ANON_KEY", process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  },
  get supabaseServiceRoleKey() {
    return required("SUPABASE_SERVICE_ROLE_KEY");
  },
  /** 32+ random chars. Signs 2FA cookies and hashes one-time codes. */
  get authSecret() {
    const v = required("AUTH_SECRET");
    if (v.length < 32) throw new ConfigError("The server setting AUTH_SECRET is too short. It must be at least 32 characters.");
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
  /** DVLA Vehicle Enquiry Service (optional: reg lookups fall back to manual entry). */
  get dvla() {
    const key = process.env.DVLA_API_KEY || null;
    return {
      key,
      url: (process.env.DVLA_API_URL || "https://driver-vehicle-licensing.api.gov.uk/vehicle-enquiry/v1/vehicles").replace(/\/$/, ""),
    };
  },
  /** DVSA MOT History API (optional). All four values come from DVSA's registration email. */
  get mot() {
    const clientId = process.env.MOT_CLIENT_ID || null;
    const clientSecret = process.env.MOT_CLIENT_SECRET || null;
    const apiKey = process.env.MOT_API_KEY || null;
    const tokenUrl = process.env.MOT_TOKEN_URL || null;
    return {
      configured: !!(clientId && clientSecret && apiKey && tokenUrl),
      clientId,
      clientSecret,
      apiKey,
      tokenUrl,
      scope: process.env.MOT_SCOPE || "https://tapi.dvsa.gov.uk/.default",
      url: (process.env.MOT_API_URL || "https://history.mot.api.gov.uk/v1/trade/vehicles").replace(/\/$/, ""),
    };
  },
  /** SumUp Cloud API (Solo reader). Server only: never sent to the browser. */
  get sumup() {
    const apiKey = process.env.SUMUP_API_KEY || null;
    const affiliateKey = process.env.SUMUP_AFFILIATE_KEY || null;
    const affiliateAppId = process.env.SUMUP_AFFILIATE_APP_ID || null;
    return {
      configured: !!(apiKey && affiliateKey && affiliateAppId),
      apiKey,
      affiliateKey,
      affiliateAppId,
      // Only overridden in tests (a local fake SumUp).
      baseUrl: (process.env.SUMUP_API_URL || "https://api.sumup.com").replace(/\/$/, ""),
    };
  },
  get isProduction() {
    return process.env.NODE_ENV === "production";
  },
};
