import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { env } from "@/lib/env";
import { hmacHex, safeEqual } from "@/lib/auth/crypto";
import { getReaderCheckout, getTransaction, poundsToPence, SumUpError, type Transaction } from "./client";

/**
 * The only code path that can mark a card payment paid.
 *
 * It never trusts a webhook body or the browser. It re-reads the result from
 * SumUp's API (the reader checkout, then the transaction) and only settles the
 * payment as successful when SumUp says SUCCESSFUL for exactly the amount we
 * asked for. Settling uses the service role: staff can't call it.
 */

export type CardOutcome = "pending" | "successful" | "failed" | "cancelled";

type PendingPayment = {
  id: string;
  status: string;
  amount_pence: number;
  sumup_reader_id: string | null;
  sumup_client_transaction_id: string | null;
  sumup_checkout_id: string | null;
  created_at: string;
};

const NEVER_SENT_AFTER_MS = 2 * 60 * 1000;

async function merchantCode(admin: ReturnType<typeof createAdminClient>) {
  const { data } = await admin.from("business_settings").select("sumup_merchant_code").single();
  return data?.sumup_merchant_code ?? null;
}

function cardDetails(t: Transaction | null) {
  return {
    p_transaction_code: t?.transaction_code ?? null,
    p_transaction_id: t?.id ?? null,
    p_card_type: t?.card?.type ?? null,
    p_last_4: t?.card?.last_4_digits ?? null,
  };
}

async function settle(admin: ReturnType<typeof createAdminClient>, id: string, status: Exclude<CardOutcome, "pending">, extra: Record<string, unknown> = {}) {
  const { data, error } = await admin.rpc("settle_card_payment", { p_payment_id: id, p_status: status, ...extra });
  if (error) throw new Error(error.message);
  return data as CardOutcome;
}

/** Checks one card payment against SumUp and records the result. Safe to call repeatedly. */
export async function verifyCardPayment(paymentId: string): Promise<{ status: CardOutcome; failureReason?: string | null }> {
  const admin = createAdminClient();
  const { data: p } = await admin
    .from("payments")
    .select("id, status, amount_pence, sumup_reader_id, sumup_client_transaction_id, sumup_checkout_id, created_at, failure_reason")
    .eq("id", paymentId)
    .eq("method", "card_sumup")
    .maybeSingle();
  if (!p) throw new Error("Card payment not found");
  const pay = p as PendingPayment & { failure_reason: string | null };
  if (pay.status !== "pending") return { status: pay.status as CardOutcome, failureReason: pay.failure_reason };

  const mc = await merchantCode(admin);
  if (!mc) return { status: "pending" };

  // The checkout never reached SumUp (or we lost its reply): look it up by our own id.
  if (!pay.sumup_client_transaction_id) {
    if (Date.now() - Date.parse(pay.created_at) < NEVER_SENT_AFTER_MS) return { status: "pending" };
    const t = await getTransaction(mc, { foreign_transaction_id: pay.id });
    if (t?.status === "SUCCESSFUL" && poundsToPence(t.amount) === pay.amount_pence) {
      return { status: await settle(admin, pay.id, "successful", { p_confirmed_amount_pence: pay.amount_pence, ...cardDetails(t), p_raw: t }) };
    }
    if (t?.status === "PENDING") return { status: "pending" };
    return { status: await settle(admin, pay.id, "failed", { p_failure_reason: "The payment never started on the card reader." }), failureReason: "The payment never started on the card reader." };
  }

  let checkoutStatus: CardOutcome = "pending";
  let failure: string | null = null;
  if (pay.sumup_checkout_id && pay.sumup_reader_id) {
    try {
      const c = await getReaderCheckout(mc, pay.sumup_reader_id, pay.sumup_checkout_id);
      checkoutStatus = c.status;
      failure = c.payment_failure_reason ?? null;
    } catch (e) {
      // Fall back to the transaction lookup below.
      if (!(e instanceof SumUpError)) throw e;
    }
  }

  const t = await getTransaction(mc, { client_transaction_id: pay.sumup_client_transaction_id });
  if (t?.status === "SUCCESSFUL") {
    const confirmed = poundsToPence(t.amount);
    if (t.currency && t.currency !== "GBP") throw new Error(`SumUp charged in ${t.currency}, not GBP`);
    return {
      status: await settle(admin, pay.id, "successful", { p_confirmed_amount_pence: confirmed, ...cardDetails(t), p_raw: t }),
    };
  }
  if (t?.status === "FAILED" || t?.status === "CANCELLED" || checkoutStatus === "failed" || checkoutStatus === "cancelled") {
    // Only give up once SumUp itself says the attempt is over.
    if (t?.status === "PENDING") return { status: "pending" };
    const outcome = t?.status === "CANCELLED" || checkoutStatus === "cancelled" ? "cancelled" : "failed";
    const reason = failure ?? (outcome === "cancelled" ? "Cancelled on the card reader." : "The card was declined.");
    return { status: await settle(admin, pay.id, outcome, { p_failure_reason: reason, p_raw: t ?? null }), failureReason: reason };
  }
  await admin.rpc("touch_card_payment", { p_payment_id: pay.id });
  return { status: "pending" };
}

// ---- Webhook URL ------------------------------------------------------------
// SumUp's reader webhook isn't signed, so the URL carries our own signature.
// That only filters junk: a valid call just makes us re-check with SumUp.

async function sign(paymentId: string) {
  return (await hmacHex(env.authSecret, `sumup-webhook:${paymentId}`)).slice(0, 32);
}

export async function webhookUrl(paymentId: string): Promise<string | null> {
  const base = env.siteUrl;
  if (!base.startsWith("https://")) return null; // SumUp requires a public HTTPS URL
  return `${base}/api/webhooks/sumup?p=${paymentId}&s=${await sign(paymentId)}`;
}

export async function checkWebhookSignature(paymentId: string, sig: string) {
  return safeEqual(sig, await sign(paymentId));
}

/** Maps SumUp's reader status onto the short status the app shows. */
export function readerStatusLabel(s: { status: "ONLINE" | "OFFLINE"; state?: string } | null): "offline" | "ready" | "busy" | "paired" {
  if (!s) return "paired";
  if (s.status === "OFFLINE") return "offline";
  return !s.state || s.state === "IDLE" ? "ready" : "busy";
}
