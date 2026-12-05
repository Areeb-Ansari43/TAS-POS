/**
 * The two addresses the app answers on.
 *
 *  - pos.…      staff only (sign-in, till, settings)
 *  - invoice.…  customers only: one page per invoice, found by its unguessable link
 *
 * Both run from the same Worker. The invoice address never sees staff cookies
 * (they're tied to the pos address), and the proxy lets it reach nothing but
 * invoice pages. Locally, with no invoice address set, invoices live at /i/<token>.
 *
 * No "server-only": the proxy uses this too. Only NEXT_PUBLIC_* values here.
 */
const strip = (u: string) => u.replace(/\/$/, "");

export function siteOrigin(): string {
  return strip(process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000");
}

/** e.g. https://invoice.theautosurgeon.co.uk, or null when invoices share the pos address. */
export function invoiceOrigin(): string | null {
  const v = process.env.NEXT_PUBLIC_INVOICE_URL;
  if (!v) return null;
  const o = strip(v);
  return o === siteOrigin() ? null : o;
}

/** Where a bare or wrong invoice address sends people. */
export function mainSiteUrl(): string {
  return process.env.NEXT_PUBLIC_MAIN_SITE_URL || "https://theautosurgeon.co.uk";
}

/** The customer's link (QR codes, PDFs, emails). */
export function publicInvoiceUrl(token: string): string {
  const inv = invoiceOrigin();
  return inv ? `${inv}/${token}` : `${siteOrigin()}/i/${token}`;
}

export function publicInvoicePdfUrl(token: string): string {
  return `${publicInvoiceUrl(token)}/pdf`;
}

/** Address for images in emails to customers, so the pos address never appears. */
export function publicAssetOrigin(): string {
  return invoiceOrigin() ?? siteOrigin();
}

export const INVOICE_TOKEN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
