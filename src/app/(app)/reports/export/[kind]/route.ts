import { getStaff } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { audit } from "@/lib/audit";
import { londonDate, PAYMENT_METHOD_LABELS, type Payment } from "@/lib/records";
import { addDays, isDay, londonDayBounds, penceToCsv, toCsv } from "@/lib/reports";

const london = (iso: string | null) =>
  iso ? new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(iso)) : "";

/** CSV exports for the accountant. Staff only; up to a year at a time. */
export async function GET(req: Request, { params }: { params: Promise<{ kind: string }> }) {
  const staff = await getStaff();
  if (!staff) return new Response("Sign in to export.", { status: 401 });
  const { kind } = await params;
  if (!["payments", "invoices", "refunds"].includes(kind)) return new Response("Unknown export.", { status: 404 });
  const url = new URL(req.url);
  const today = londonDate();
  const from = url.searchParams.get("from");
  const to = url.searchParams.get("to");
  if (!isDay(from) || !isDay(to) || from > to || to > today) return new Response("Pick a valid date range.", { status: 400 });
  if (from < addDays(to, -366)) return new Response("Export up to a year at a time.", { status: 400 });
  const start = londonDayBounds(from).start;
  const end = londonDayBounds(to).end;
  const supabase = await createClient();
  let csv = "";

  if (kind === "payments") {
    const { data, error } = await supabase
      .from("payments")
      .select("paid_at, created_at, amount_pence, refunded_pence, method, status, reg, customer_name, card_type, last_4, sumup_transaction_code, manual_reference, invoice:invoices(invoice_number)")
      .gte("created_at", start)
      .lt("created_at", end)
      .order("created_at")
      .limit(20000);
    if (error) return new Response("Couldn't read payments.", { status: 500 });
    csv = toCsv(
      ["Date", "Invoice", "Reg", "Customer", "Method", "Status", "Amount", "Refunded", "Card", "SumUp code", "Reference"],
      (data ?? []).map((p) => {
        const inv = p.invoice as unknown as { invoice_number: string | null } | null;
        return [london(p.paid_at ?? p.created_at), inv?.invoice_number, p.reg, p.customer_name, PAYMENT_METHOD_LABELS[p.method as Payment["method"]], p.status, penceToCsv(p.amount_pence), penceToCsv(p.refunded_pence), [p.card_type, p.last_4].filter(Boolean).join(" "), p.sumup_transaction_code, p.manual_reference];
      }),
    );
  } else if (kind === "invoices") {
    const { data, error } = await supabase
      .from("invoices")
      .select("invoice_number, issue_date, due_date, status, customer_name, vehicle_reg, subtotal_pence, discount_pence, vat_total_pence, total_pence, amount_paid_pence, refunded_pence, balance_due_pence, void_reason")
      .eq("kind", "invoice")
      .neq("status", "draft")
      .gte("issue_date", from)
      .lte("issue_date", to)
      .order("issue_date")
      .order("invoice_number")
      .limit(20000);
    if (error) return new Response("Couldn't read invoices.", { status: 500 });
    csv = toCsv(
      ["Invoice", "Issued", "Due", "Status", "Customer", "Reg", "Net", "Discount", "VAT", "Total", "Paid", "Refunded", "Owed", "Void reason"],
      (data ?? []).map((i) => [i.invoice_number, i.issue_date, i.due_date, i.status, i.customer_name, i.vehicle_reg, penceToCsv(i.subtotal_pence), penceToCsv(i.discount_pence), penceToCsv(i.vat_total_pence), penceToCsv(i.total_pence), penceToCsv(i.amount_paid_pence), penceToCsv(i.refunded_pence), penceToCsv(i.balance_due_pence), i.void_reason]),
    );
  } else {
    const [{ data, error }, { data: team }] = await Promise.all([
      supabase
        .from("refunds")
        .select("created_at, completed_at, amount_pence, method, status, reason, failure_reason, staff_user_id, payment:payments(reg, customer_name, invoice:invoices(invoice_number))")
        .gte("created_at", start)
        .lt("created_at", end)
        .order("created_at")
        .limit(20000),
      supabase.from("staff_profiles").select("id, name"),
    ]);
    if (error) return new Response("Couldn't read refunds.", { status: 500 });
    const names = new Map((team ?? []).map((s) => [s.id as string, s.name as string]));
    csv = toCsv(
      ["Date", "Invoice", "Reg", "Customer", "Method", "Status", "Amount", "Reason", "By", "Failure"],
      (data ?? []).map((r) => {
        const p = r.payment as unknown as { reg: string; customer_name: string; invoice: { invoice_number: string | null } | null } | null;
        return [london(r.completed_at ?? r.created_at), p?.invoice?.invoice_number, p?.reg, p?.customer_name, r.method ? PAYMENT_METHOD_LABELS[r.method as Payment["method"]] : "", r.status, penceToCsv(r.amount_pence), r.reason, r.staff_user_id ? names.get(r.staff_user_id) : "", r.failure_reason];
      }),
    );
  }

  await audit("report.export", "report", kind, staff.id, { from, to });
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="auto-surgeon-${kind}-${from}-to-${to}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
