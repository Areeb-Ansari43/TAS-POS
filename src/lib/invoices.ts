import "server-only";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import type { DocumentLine, Invoice, Payment, Refund } from "@/lib/records";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type LoadedInvoice = {
  invoice: Invoice & {
    job: { id: string; job_number: string; status: string; fault_description: string | null } | null;
    vehicle: { id: string; reg: string; make: string | null; model: string | null } | null;
  };
  lines: DocumentLine[];
  payments: Payment[];
  refunds: Refund[];
};

const SELECT = "*, job:jobs(id, job_number, status, fault_description), vehicle:vehicles(id, reg, make, model)";
const PAYMENT_SELECT = "id, amount_pence, method, status, paid_at, cash_tendered_pence, card_type, last_4, refunded_pence, failure_reason, manual_reference, sumup_transaction_code, created_at";
const REFUND_SELECT = "id, payment_id, amount_pence, reason, status, failure_reason, created_at, payment:payments!inner(invoice_id)";

/** An invoice for signed-in staff (RLS applies). */
export async function loadInvoice(id: string): Promise<LoadedInvoice | null> {
  if (!UUID.test(id)) return null;
  const supabase = await createClient();
  const [{ data: inv }, { data: lines }, { data: payments }, { data: refunds }] = await Promise.all([
    supabase.from("invoices").select(SELECT).eq("id", id).eq("kind", "invoice").maybeSingle(),
    supabase.from("invoice_lines").select("*").eq("invoice_id", id).order("position"),
    supabase.from("payments").select(PAYMENT_SELECT).eq("invoice_id", id).order("created_at"),
    supabase.from("refunds").select(REFUND_SELECT).eq("payment.invoice_id", id).order("created_at"),
  ]);
  if (!inv) return null;
  return {
    invoice: inv as LoadedInvoice["invoice"],
    lines: (lines ?? []) as DocumentLine[],
    payments: (payments ?? []) as Payment[],
    refunds: (refunds ?? []) as unknown as Refund[],
  };
}

/**
 * The customer's copy, found by the unguessable token in the QR code.
 * Uses the service role because the customer isn't signed in, so it only ever
 * returns an issued invoice (never a draft or an estimate) and only for an exact token.
 */
export async function loadInvoiceByToken(token: string): Promise<LoadedInvoice | null> {
  if (!UUID.test(token)) return null;
  const admin = createAdminClient();
  const { data: inv } = await admin.from("invoices").select(SELECT).eq("public_token", token).eq("kind", "invoice").neq("status", "draft").maybeSingle();
  if (!inv) return null;
  const [{ data: lines }, { data: payments }, { data: refunds }] = await Promise.all([
    admin.from("invoice_lines").select("*").eq("invoice_id", inv.id).order("position"),
    admin.from("payments").select(PAYMENT_SELECT).eq("invoice_id", inv.id).order("created_at"),
    admin.from("refunds").select(REFUND_SELECT).eq("payment.invoice_id", inv.id).eq("status", "successful").order("created_at"),
  ]);
  return {
    invoice: inv as LoadedInvoice["invoice"],
    lines: (lines ?? []) as DocumentLine[],
    payments: (payments ?? []) as Payment[],
    refunds: (refunds ?? []) as unknown as Refund[],
  };
}

/** Payments where money was taken (including ones later refunded). */
export function successfulPayments(payments: Payment[]) {
  return payments.filter((p) => p.status === "successful" || p.status === "part_refunded" || p.status === "refunded");
}
