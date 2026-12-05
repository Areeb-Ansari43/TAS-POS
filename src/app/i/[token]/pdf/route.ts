import { loadInvoiceByToken } from "@/lib/invoices";
import { mainSiteUrl, publicInvoiceUrl } from "@/lib/hosts";
import { invoiceFileName, renderInvoicePdf } from "@/lib/pdf/invoice-pdf";

/**
 * The customer's PDF copy. No sign-in: the link carries a random 122-bit token,
 * only works for issued invoices, and is never cached or indexed.
 * ?download=1 saves it instead of opening it.
 */
export async function GET(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const headers = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow", "Referrer-Policy": "no-referrer" };
  const loaded = await loadInvoiceByToken(token).catch(() => null);
  if (!loaded) return Response.redirect(mainSiteUrl(), 302);
  // The snapshot taken when the invoice was issued holds the business details.
  const bytes = await renderInvoicePdf(loaded, {}, { publicUrl: publicInvoiceUrl(loaded.invoice.public_token) });
  const name = invoiceFileName(loaded.invoice.invoice_number, loaded.invoice.vehicle_reg);
  const download = new URL(req.url).searchParams.get("download") === "1";
  return new Response(bytes as BodyInit, {
    headers: {
      ...headers,
      "Content-Type": "application/pdf",
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${name}"`,
    },
  });
}
