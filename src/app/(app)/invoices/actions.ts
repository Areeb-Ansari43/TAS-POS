"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getStaff } from "@/lib/auth/session";
import { audit } from "@/lib/audit";
import { checkLines } from "@/lib/document-lines";
import { friendlyDbError, type ActionResult } from "@/lib/validate";

const SIGN_IN = "Your session has ended. Sign in again.";
const UUID = /^[0-9a-f-]{36}$/i;

export async function saveInvoiceAction(id: string, lines: unknown, notes: string): Promise<ActionResult<{ rowErrors?: Record<string, string> }>> {
  const staff = await getStaff();
  if (!staff) return { error: SIGN_IN };
  if (!UUID.test(id)) return { error: "Invoice not found." };
  const checked = checkLines(lines);
  if (!checked.lines) return { error: checked.error, data: { rowErrors: checked.rowErrors } };
  const supabase = await createClient();
  const { error } = await supabase.rpc("save_document_lines", { p_invoice_id: id, p_lines: checked.lines, p_notes: String(notes ?? "").slice(0, 2000) });
  if (error) return { error: friendlyDbError(error) };
  revalidatePath(`/invoices/${id}`);
  return { ok: true, savedAt: Date.now() };
}

/** Saves the lines, then issues: number, lock, job completed. */
export async function issueInvoiceAction(id: string, lines: unknown, notes: string): Promise<ActionResult<{ rowErrors?: Record<string, string> }>> {
  const saved = await saveInvoiceAction(id, lines, notes);
  if (!saved?.ok) return saved;
  const staff = await getStaff();
  if (!staff) return { error: SIGN_IN };
  const supabase = await createClient();
  const { data: number, error } = await supabase.rpc("issue_invoice", { p_invoice_id: id });
  if (error) return { error: friendlyDbError(error) };
  await audit("invoice.issue", "invoice", id, staff.id, { number });
  revalidatePath(`/invoices/${id}`);
  revalidatePath("/invoices");
  revalidatePath("/jobs");
  return { ok: true, savedAt: Date.now() };
}

/**
 * Cash or bank transfer, confirmed by the member of staff taking it.
 * Card payments never come through here (SumUp Solo, Phase 4).
 */
export async function recordPaymentAction(id: string, method: string, amountPence: number, tenderedPence: number | null): Promise<ActionResult> {
  const staff = await getStaff();
  if (!staff) return { error: SIGN_IN };
  if (!UUID.test(id)) return { error: "Invoice not found." };
  if (method !== "cash" && method !== "bank_transfer") return { error: "Card payments are taken on the card reader." };
  if (!Number.isInteger(amountPence) || amountPence <= 0) return { fieldErrors: { amount: "Enter the amount paid." } };
  if (tenderedPence !== null && (!Number.isInteger(tenderedPence) || tenderedPence < amountPence)) {
    return { fieldErrors: { tendered: "That's less than the amount being paid." } };
  }
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("record_manual_payment", {
    p_invoice_id: id,
    p_method: method,
    p_amount_pence: amountPence,
    p_cash_tendered_pence: method === "cash" ? tenderedPence : null,
  });
  if (error) return { error: friendlyDbError(error) };
  await audit("payment.record", "payment", data as string, staff.id, { invoice: id, method, amount_pence: amountPence });
  revalidatePath(`/invoices/${id}`);
  revalidatePath("/invoices");
  return { ok: true, savedAt: Date.now() };
}

export async function voidInvoiceAction(id: string, reason: string): Promise<ActionResult> {
  const staff = await getStaff();
  if (!staff) return { error: SIGN_IN };
  if (!UUID.test(id)) return { error: "Invoice not found." };
  const why = String(reason ?? "").trim().slice(0, 500);
  if (!why) return { fieldErrors: { reason: "Say why the invoice is being voided." } };
  const supabase = await createClient();
  const { error } = await supabase.rpc("void_invoice", { p_invoice_id: id, p_reason: why });
  if (error) return { error: friendlyDbError(error) };
  await audit("invoice.void", "invoice", id, staff.id, { reason: why });
  revalidatePath(`/invoices/${id}`);
  revalidatePath("/invoices");
  revalidatePath("/jobs");
  return { ok: true, savedAt: Date.now() };
}
