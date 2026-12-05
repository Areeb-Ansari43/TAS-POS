import { publicInvoiceUrl } from "@/lib/hosts";
import { getStaff } from "@/lib/auth/session";
import { getSettings } from "@/lib/settings";
import { loadInvoice } from "@/lib/invoices";
import { invoiceFileName, renderInvoicePdf } from "@/lib/pdf/invoice-pdf";

/** Staff copy of an invoice PDF. ?download=1 saves it instead of opening it. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const staff = await getStaff();
  if (!staff) return new Response("Sign in to see invoices.", { status: 401 });
  const { id } = await params;
  const [loaded, settings] = await Promise.all([loadInvoice(id), getSettings()]);
  if (!loaded) return new Response("Invoice not found.", { status: 404 });
  const bytes = await renderInvoicePdf(loaded, settings, { publicUrl: publicInvoiceUrl(loaded.invoice.public_token) });
  const name = invoiceFileName(loaded.invoice.invoice_number, loaded.invoice.vehicle_reg);
  const download = new URL(req.url).searchParams.get("download") === "1";
  return new Response(bytes as BodyInit, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${name}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
