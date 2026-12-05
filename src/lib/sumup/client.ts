import "server-only";
import { env } from "@/lib/env";

/**
 * SumUp Cloud API (Solo reader), written against developer.sumup.com and
 * its OpenAPI spec (https://developer.sumup.com/openapi.json):
 *
 *   POST   /v0.1/merchants/{mc}/readers                         pair (pairing_code, name)
 *   GET    /v0.1/merchants/{mc}/readers/{id}                    reader
 *   DELETE /v0.1/merchants/{mc}/readers/{id}                    unpair
 *   GET    /v0.1/merchants/{mc}/readers/{id}/status             status (ONLINE/OFFLINE, IDLE, WAITING_FOR_CARD…)
 *   POST   /v0.1/merchants/{mc}/readers/{id}/checkout           start a charge (async)
 *   GET    /v0.1/merchants/{mc}/readers/{id}/checkout/{chk}     checkout result
 *   POST   /v0.1/merchants/{mc}/readers/{id}/terminate          cancel on the reader
 *   GET    /v2.1/merchants/{mc}/transactions?client_transaction_id=  transaction
 *   POST   /v1.0/merchants/{mc}/payments/{txn_id}/refunds       refund (amount in minor units, omit for full)
 *
 * Auth is "Authorization: Bearer <API key>". The key never leaves the server.
 */

export class SumUpError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string | null = null,
    readonly detail: string | null = null,
  ) {
    super(message);
    this.name = "SumUpError";
  }
}

export class SumUpNotConfigured extends Error {
  constructor() {
    super("Card payments aren't set up yet. Add the SumUp keys in Cloudflare (SUMUP_API_KEY, SUMUP_AFFILIATE_KEY, SUMUP_AFFILIATE_APP_ID).");
    this.name = "SumUpNotConfigured";
  }
}

type Json = Record<string, unknown>;

function apiKey() {
  const k = env.sumup.apiKey;
  if (!k) throw new SumUpNotConfigured();
  return k;
}

/** Pulls a code and a message out of SumUp's two error shapes (RFC 9457 problem, or { errors: {...} }). */
function readError(status: number, body: unknown): SumUpError {
  let code: string | null = null;
  let detail: string | null = null;
  if (body && typeof body === "object") {
    const b = body as Json;
    const errs = (b.errors ?? null) as Json | null;
    if (errs && typeof errs === "object") {
      code = typeof errs.type === "string" ? errs.type : null;
      detail = typeof errs.detail === "string" ? errs.detail : JSON.stringify(errs).slice(0, 300);
    }
    if (typeof b.type === "string") code = code ?? b.type.split("/").pop()!.toUpperCase().replace(/-/g, "_");
    if (typeof b.detail === "string") detail = detail ?? b.detail;
    if (typeof b.error_code === "string") code = code ?? b.error_code;
    if (typeof b.message === "string") detail = detail ?? b.message;
  }
  return new SumUpError(friendly(status, code, detail), status, code, detail);
}

function friendly(status: number, code: string | null, detail: string | null): string {
  const c = (code ?? "").toUpperCase();
  const d = (detail ?? "").toLowerCase();
  if (status === 401) return "SumUp rejected the API key. Check SUMUP_API_KEY in Cloudflare.";
  if (status === 403) return "This SumUp account isn't allowed to do that. Check the API key's account.";
  if (c.includes("AFFILIATE") || d.includes("affiliate")) return "SumUp rejected the affiliate key. Check SUMUP_AFFILIATE_KEY and SUMUP_AFFILIATE_APP_ID.";
  if (c.includes("OFFLINE") || d.includes("offline")) return "The card reader is offline. Check it's switched on and connected to Wi-Fi.";
  if (d.includes("busy") || d.includes("in progress") || c.includes("BUSY")) return "The card reader is busy with another payment. Wait a moment and try again.";
  if (status === 404) return "SumUp couldn't find that. If the reader was unpaired, pair it again in Settings.";
  if (status === 409) return "SumUp refused because of the current state. Try again in a moment.";
  if (status === 429) return "SumUp is rate limiting us. Wait a few seconds and try again.";
  if (status >= 500) return "SumUp is having problems right now. Try again in a minute.";
  return detail ? `SumUp: ${detail}` : "SumUp couldn't process that request.";
}

async function call<T>(method: "GET" | "POST" | "DELETE" | "PATCH", path: string, body?: Json, timeoutMs = 15000): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${env.sumup.baseUrl}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${apiKey()}`,
        Accept: "application/json",
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e) {
    if (e instanceof SumUpNotConfigured) throw e;
    throw new SumUpError("Couldn't reach SumUp. Check the internet connection and try again.", 0, "NETWORK");
  }
  const text = await res.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = text;
    }
  }
  if (!res.ok) throw readError(res.status, parsed);
  return parsed as T;
}

const enc = encodeURIComponent;
const m = (merchantCode: string) => `/v0.1/merchants/${enc(merchantCode)}`;

// ---- Readers ---------------------------------------------------------------

export type SumUpReader = {
  id: string;
  name: string;
  status: "unknown" | "processing" | "paired" | "expired";
  device: { identifier: string; model: "solo" | "virtual-solo" | string };
  created_at: string;
  updated_at: string;
};

export function pairReader(merchantCode: string, pairingCode: string, name: string) {
  return call<SumUpReader>("POST", `${m(merchantCode)}/readers`, { pairing_code: pairingCode, name });
}

export function getReader(merchantCode: string, readerId: string) {
  return call<SumUpReader>("GET", `${m(merchantCode)}/readers/${enc(readerId)}`);
}

export function deleteReader(merchantCode: string, readerId: string) {
  return call<unknown>("DELETE", `${m(merchantCode)}/readers/${enc(readerId)}`);
}

export type ReaderStatus = {
  status: "ONLINE" | "OFFLINE";
  state?: "IDLE" | "SELECTING_TIP" | "WAITING_FOR_CARD" | "WAITING_FOR_PIN" | "WAITING_FOR_SIGNATURE" | "UPDATING_FIRMWARE";
  battery_level?: number;
  connection_type?: string;
  firmware_version?: string;
  last_activity?: string;
};

export async function getReaderStatus(merchantCode: string, readerId: string): Promise<ReaderStatus> {
  const r = await call<{ data: ReaderStatus }>("GET", `${m(merchantCode)}/readers/${enc(readerId)}/status`, undefined, 8000);
  return r.data;
}

// ---- Checkouts on the reader ------------------------------------------------

export type CreatedCheckout = { checkout_id?: string; client_transaction_id: string };

export async function startReaderCheckout(
  merchantCode: string,
  readerId: string,
  opts: { amountPence: number; description: string; returnUrl: string | null; foreignTransactionId: string },
): Promise<CreatedCheckout> {
  const { affiliateKey, affiliateAppId } = env.sumup;
  if (!affiliateKey || !affiliateAppId) throw new SumUpNotConfigured();
  if (!Number.isInteger(opts.amountPence) || opts.amountPence <= 0) throw new Error("Amount must be whole pence");
  const body: Json = {
    total_amount: { currency: "GBP", minor_unit: 2, value: opts.amountPence },
    description: opts.description.slice(0, 120),
    // SumUp: Affiliate Keys are mandatory for Solo Cloud API checkouts.
    affiliate: { app_id: affiliateAppId, key: affiliateKey, foreign_transaction_id: opts.foreignTransactionId },
  };
  if (opts.returnUrl?.startsWith("https://")) body.return_url = opts.returnUrl;
  const r = await call<{ data: CreatedCheckout }>("POST", `${m(merchantCode)}/readers/${enc(readerId)}/checkout`, body);
  if (!r?.data?.client_transaction_id) throw new SumUpError("SumUp didn't confirm the checkout. Try again.", 502, "NO_CLIENT_TRANSACTION_ID");
  return r.data;
}

export type ReaderCheckout = {
  checkout_id: string;
  client_transaction_id: string;
  status: "pending" | "successful" | "failed" | "cancelled";
  payment_status: string | null;
  payment_failure_reason: string | null;
  total_amount: { currency: string; value: number };
  valid_until: string;
  updated_at: string;
};

export async function getReaderCheckout(merchantCode: string, readerId: string, checkoutId: string): Promise<ReaderCheckout> {
  const r = await call<{ data: ReaderCheckout }>("GET", `${m(merchantCode)}/readers/${enc(readerId)}/checkout/${enc(checkoutId)}`, undefined, 10000);
  return r.data;
}

export function terminateReaderCheckout(merchantCode: string, readerId: string) {
  return call<unknown>("POST", `${m(merchantCode)}/readers/${enc(readerId)}/terminate`, undefined, 10000);
}

// ---- Transactions & refunds -------------------------------------------------

export type Transaction = {
  id?: string;
  transaction_code?: string;
  amount?: number; // major units, e.g. 10.1 = £10.10
  currency?: string;
  status?: "SUCCESSFUL" | "CANCELLED" | "FAILED" | "PENDING" | "REFUNDED";
  simple_status?: string;
  client_transaction_id?: string;
  foreign_transaction_id?: string;
  card?: { type?: string; last_4_digits?: string };
  timestamp?: string;
};

/** null when SumUp has no such transaction (yet). */
export async function getTransaction(merchantCode: string, by: { client_transaction_id?: string; foreign_transaction_id?: string }): Promise<Transaction | null> {
  const q = new URLSearchParams(Object.entries(by).filter(([, v]) => v) as [string, string][]);
  try {
    return await call<Transaction>("GET", `/v2.1/merchants/${enc(merchantCode)}/transactions?${q}`, undefined, 10000);
  } catch (e) {
    if (e instanceof SumUpError && e.status === 404) return null;
    throw e;
  }
}

export type HistoryItem = {
  transaction_id?: string;
  transaction_code?: string;
  amount?: number;
  currency?: string;
  timestamp?: string;
  status?: string;
  type?: string;
  payment_type?: string;
  refunded_amount?: number;
  card_type?: string;
};

/** Every transaction created in [oldest, newest), following SumUp's "next" links (at most 10 pages of 100). */
export async function listTransactions(merchantCode: string, oldest: string, newest: string): Promise<HistoryItem[]> {
  const base = `/v2.1/merchants/${enc(merchantCode)}/transactions/history`;
  let query = new URLSearchParams({ limit: "100", order: "ascending", oldest_time: oldest, newest_time: newest }).toString();
  const out: HistoryItem[] = [];
  for (let page = 0; page < 10; page++) {
    const r = await call<{ items?: HistoryItem[]; links?: { rel: string; href: string }[] }>("GET", `${base}?${query}`, undefined, 15000);
    out.push(...(r.items ?? []));
    const next = (r.links ?? []).find((l) => l.rel === "next")?.href;
    if (!next || !(r.items ?? []).length) break;
    query = next.replace(/^\?/, "");
  }
  return out;
}

/** Full refund when amountPence is omitted. SumUp answers 201 with an empty body. */
export function refundTransaction(merchantCode: string, transactionId: string, amountPence?: number) {
  return call<unknown>(
    "POST",
    `/v1.0/merchants/${enc(merchantCode)}/payments/${enc(transactionId)}/refunds`,
    amountPence === undefined ? undefined : { amount: amountPence },
  );
}

/** SumUp reports transaction amounts in pounds (float). */
export function poundsToPence(amount: number | undefined): number | null {
  if (typeof amount !== "number" || !Number.isFinite(amount)) return null;
  return Math.round(amount * 100);
}
