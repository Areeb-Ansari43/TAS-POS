import { env } from "@/lib/env";
import { loadInvoiceByToken } from "@/lib/invoices";
import { invoiceFileName, renderInvoicePdf } from "@/lib/pdf/invoice-pdf";

/**
 * The customer's copy, opened from the QR code on the counter screen.
 * No sign-in: the link carries a random 122-bit token, only works for issued
 * invoices, and is never cached or indexed.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const headers = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow", "Referrer-Policy": "no-referrer" };
  const loaded = await loadInvoiceByToken(token).catch(() => null);
  if (!loaded) return new Response("This invoice link isn't valid. Ask the garage for a new one.", { status: 404, headers: { ...headers, "Content-Type": "text/plain; charset=utf-8" } });
  // The snapshot taken when the invoice was issued holds the business details.
  const bytes = await renderInvoicePdf(loaded, {}, { publicUrl: `${env.siteUrl}/i/${loaded.invoice.public_token}` });
  const name = invoiceFileName(loaded.invoice.invoice_number, loaded.invoice.vehicle_reg);
  return new Response(bytes as BodyInit, {
    headers: { ...headers, "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${name}"` },
  });
}
