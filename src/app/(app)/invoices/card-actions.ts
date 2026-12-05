"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getStaff } from "@/lib/auth/session";
import { audit } from "@/lib/audit";
import { env } from "@/lib/env";
import { friendlyDbError, type ActionResult } from "@/lib/validate";
import { getReaderStatus, getTransaction, poundsToPence, refundTransaction, startReaderCheckout, SumUpError, SumUpNotConfigured, terminateReaderCheckout } from "@/lib/sumup/client";
import { verifyCardPayment, webhookUrl, type CardOutcome } from "@/lib/sumup/card-payments";

const SIGN_IN = "Your session has ended. Sign in again.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function sumupMessage(e: unknown) {
  if (e instanceof SumUpError || e instanceof SumUpNotConfigured) return e.message;
  return "Something went wrong talking to SumUp. Try again.";
}

async function readerConfig() {
  const supabase = await createClient();
  const { data } = await supabase.from("business_settings").select("sumup_merchant_code, sumup_reader_id").single();
  return { merchantCode: data?.sumup_merchant_code ?? null, readerId: data?.sumup_reader_id ?? null };
}

/**
 * Sends the amount to the Solo. The payment stays pending (not paid) until
 * SumUp confirms it; the till then polls checkCardPaymentAction.
 */
export async function startCardPaymentAction(invoiceId: string, amountPence: number): Promise<ActionResult<{ paymentId: string }>> {
  const staff = await getStaff();
  if (!staff) return { error: SIGN_IN };
  if (!UUID.test(invoiceId)) return { error: "Invoice not found." };
  if (!Number.isInteger(amountPence) || amountPence <= 0) return { fieldErrors: { amount: "Enter the amount to charge." } };
  if (!env.sumup.configured) return { error: new SumUpNotConfigured().message };
  const { merchantCode, readerId } = await readerConfig();
  if (!merchantCode || !readerId) return { error: "Pair the card reader in Settings first." };

  const supabase = await createClient();
  const { data: paymentId, error } = await supabase.rpc("start_card_payment", { p_invoice_id: invoiceId, p_amount_pence: amountPence, p_reader_id: readerId });
  if (error) return { error: friendlyDbError(error) };
  const id = paymentId as string;
  const { data: inv } = await supabase.from("invoices").select("invoice_number, vehicle_reg").eq("id", invoiceId).single();

  const admin = createAdminClient();
  try {
    const checkout = await startReaderCheckout(merchantCode, readerId, {
      amountPence,
      description: `${inv?.invoice_number ?? "Invoice"} ${inv?.vehicle_reg ?? ""}`.trim(),
      returnUrl: await webhookUrl(id),
      foreignTransactionId: id,
    });
    const { error: attachErr } = await admin.rpc("attach_card_checkout", {
      p_payment_id: id,
      p_client_transaction_id: checkout.client_transaction_id,
      p_checkout_id: checkout.checkout_id ?? null,
    });
    if (attachErr) console.error("[sumup] attach failed", attachErr.message);
  } catch (e) {
    // SumUp definitely refused it (4xx): nothing was charged, close the attempt.
    // Network trouble or a 5xx: it may have reached the reader, so leave it
    // pending and let the check look it up by our own id.
    const refused = e instanceof SumUpNotConfigured || (e instanceof SumUpError && e.status >= 400 && e.status < 500);
    if (refused) {
      await admin.rpc("settle_card_payment", { p_payment_id: id, p_status: "failed", p_failure_reason: sumupMessage(e) });
      return { error: sumupMessage(e) };
    }
  }
  await audit("payment.card_start", "payment", id, staff.id, { invoice: invoiceId, amount_pence: amountPence });
  return { ok: true, data: { paymentId: id } };
}

export type CardCheck = { status: CardOutcome; failureReason?: string | null; readerState?: string | null; readerOnline?: boolean };

/** Asks SumUp how the payment is going. Marks it paid only when SumUp confirms. */
export async function checkCardPaymentAction(paymentId: string): Promise<ActionResult<CardCheck>> {
  const staff = await getStaff();
  if (!staff) return { error: SIGN_IN };
  if (!UUID.test(paymentId)) return { error: "Payment not found." };
  try {
    const r = await verifyCardPayment(paymentId);
    let readerState: string | null = null;
    let readerOnline: boolean | undefined;
    if (r.status === "pending") {
      const { merchantCode, readerId } = await readerConfig();
      if (merchantCode && readerId) {
        const s = await getReaderStatus(merchantCode, readerId).catch(() => null);
        readerState = s?.state ?? null;
        readerOnline = s ? s.status === "ONLINE" : undefined;
      }
    } else {
      revalidatePath("/invoices", "layout");
    }
    return { ok: true, data: { ...r, readerState, readerOnline } };
  } catch (e) {
    return { error: sumupMessage(e) };
  }
}

/** Stops the payment on the reader. SumUp then reports it as failed. */
export async function cancelCardPaymentAction(paymentId: string): Promise<ActionResult<CardCheck>> {
  const staff = await getStaff();
  if (!staff) return { error: SIGN_IN };
  if (!UUID.test(paymentId)) return { error: "Payment not found." };
  const admin = createAdminClient();
  const { data: p } = await admin.from("payments").select("sumup_reader_id, status").eq("id", paymentId).maybeSingle();
  const { merchantCode } = await readerConfig();
  if (p?.status === "pending" && merchantCode && p.sumup_reader_id) {
    try {
      await terminateReaderCheckout(merchantCode, p.sumup_reader_id);
    } catch (e) {
      // 422 = nothing waiting on the reader any more; still re-check below.
      if (!(e instanceof SumUpError) || (e.status !== 422 && e.status !== 404)) return { error: sumupMessage(e) };
    }
  }
  await audit("payment.card_cancel", "payment", paymentId, staff.id);
  return checkCardPaymentAction(paymentId);
}

/** Admin only: the customer paid by card on a different machine. */
export async function recordOtherTerminalAction(invoiceId: string, amountPence: number, reference: string, note: string): Promise<ActionResult> {
  const staff = await getStaff();
  if (!staff) return { error: SIGN_IN };
  if (staff.role !== "admin") return { error: "Only an admin can do this." };
  if (!UUID.test(invoiceId)) return { error: "Invoice not found." };
  if (!Number.isInteger(amountPence) || amountPence <= 0) return { fieldErrors: { amount: "Enter the amount paid." } };
  const ref = String(reference ?? "").trim();
  if (ref.length < 3) return { fieldErrors: { reference: "Enter the receipt or transaction code from the other terminal." } };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("record_manual_card_payment", {
    p_invoice_id: invoiceId,
    p_amount_pence: amountPence,
    p_reference: ref.slice(0, 120),
    p_note: String(note ?? "").slice(0, 500),
  });
  if (error) return { error: friendlyDbError(error) };
  await audit("payment.card_manual", "payment", data as string, staff.id, { invoice: invoiceId, amount_pence: amountPence, reference: ref });
  revalidatePath(`/invoices/${invoiceId}`);
  return { ok: true, savedAt: Date.now() };
}

/** Sum of refunds SumUp has on record for a transaction, in pence. */
async function sumupRefundedPence(merchantCode: string, clientTransactionId: string) {
  const t = (await getTransaction(merchantCode, { client_transaction_id: clientTransactionId })) as
    | (Awaited<ReturnType<typeof getTransaction>> & { events?: { type?: string; status?: string; amount?: number }[] })
    | null;
  return (t?.events ?? []).filter((e) => e.type === "REFUND" && e.status !== "FAILED").reduce((n, e) => n + (poundsToPence(e.amount) ?? 0), 0);
}

/**
 * Admin only. Card (SumUp) refunds go to SumUp first and are only recorded once
 * SumUp accepts them. Cash / transfer / other-terminal refunds are recorded as
 * given back by hand.
 */
export async function refundPaymentAction(paymentId: string, amountPence: number, reason: string): Promise<ActionResult> {
  const staff = await getStaff();
  if (!staff) return { error: SIGN_IN };
  if (staff.role !== "admin") return { error: "Only an admin can refund payments." };
  if (!UUID.test(paymentId)) return { error: "Payment not found." };
  if (!Number.isInteger(amountPence) || amountPence <= 0) return { fieldErrors: { amount: "Enter the amount to refund." } };
  const why = String(reason ?? "").trim().slice(0, 500);
  if (!why) return { fieldErrors: { reason: "Say why the money is being refunded." } };

  const supabase = await createClient();
  const { data: refundId, error } = await supabase.rpc("start_refund", { p_payment_id: paymentId, p_amount_pence: amountPence, p_reason: why });
  if (error) return { error: friendlyDbError(error) };

  const admin = createAdminClient();
  const { data: pay } = await admin
    .from("payments")
    .select("invoice_id, method, amount_pence, refunded_pence, sumup_transaction_id, sumup_client_transaction_id")
    .eq("id", paymentId)
    .single();

  if (pay?.method === "card_sumup") {
    const { merchantCode } = await readerConfig();
    const full = pay.refunded_pence === 0 && amountPence === pay.amount_pence;
    let ok = false;
    let failure: string | null = null;
    try {
      if (!merchantCode) throw new SumUpError("The SumUp merchant code is missing in Settings.", 400);
      await refundTransaction(merchantCode, pay.sumup_transaction_id!, full ? undefined : amountPence);
      ok = true;
    } catch (e) {
      failure = sumupMessage(e);
      // Unsure whether SumUp did it (network / 5xx)? Ask SumUp before deciding.
      const unsure = !(e instanceof SumUpError) || e.status === 0 || e.status >= 500;
      if (unsure && merchantCode && pay.sumup_client_transaction_id) {
        const refunded = await sumupRefundedPence(merchantCode, pay.sumup_client_transaction_id).catch(() => null);
        if (refunded !== null && refunded >= pay.refunded_pence + amountPence) ok = true;
      }
    }
    await admin.rpc("finish_refund", { p_refund_id: refundId, p_ok: ok, p_reference: ok ? pay.sumup_transaction_id : null, p_failure_reason: ok ? null : failure });
    if (!ok) return { error: failure ?? "SumUp didn't accept the refund." };
  }
  await audit("payment.refund", "payment", paymentId, staff.id, { amount_pence: amountPence, reason: why, method: pay?.method });
  if (pay) revalidatePath(`/invoices/${pay.invoice_id}`);
  revalidatePath("/payments");
  return { ok: true, savedAt: Date.now() };
}
