/** Row shapes for customers, vehicles, jobs and estimates, plus display helpers. */
import type { JobStatus } from "@/lib/jobs";
import type { LineType } from "@/lib/vat";
import type { MotTest } from "@/lib/vehicle-lookup-types";

export type Customer = {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  postcode: string | null;
  notes: string | null;
  created_at: string;
};

export type Vehicle = {
  id: string;
  customer_id: string | null;
  reg: string;
  reg_override: boolean;
  make: string | null;
  model: string | null;
  colour: string | null;
  year: number | null;
  vin: string | null;
  last_mileage: number | null;
  fuel_type: string | null;
  engine_cc: number | null;
  first_registered: string | null;
  tax_status: string | null;
  tax_due_date: string | null;
  mot_status: string | null;
  mot_expiry_date: string | null;
  mot_tests: MotTest[];
  looked_up_at: string | null;
  notes: string | null;
};

export type Job = {
  id: string;
  job_number: string;
  vehicle_id: string;
  customer_id: string;
  status: JobStatus;
  fault_description: string | null;
  work_carried_out: string | null;
  mileage_in: number | null;
  assigned_mechanic: string | null;
  date_in: string;
  date_ready: string | null;
  promised_at: string | null;
  keep_until: string | null;
  is_mot: boolean;
  internal_notes: string | null;
  collected_at: string | null;
  cancelled_reason: string | null;
  created_at: string;
  updated_at: string;
};

export type JobEvent = {
  id: number;
  kind: "created" | "status" | "note" | "estimate_issued" | "estimate_approved" | "estimate_declined" | "invoice_issued" | "payment" | "invoice_void" | "refund" | "mot";
  from_status: JobStatus | null;
  to_status: JobStatus | null;
  note: string | null;
  created_by: string | null;
  created_at: string;
};

export type DocumentLine = {
  id?: string;
  position?: number;
  type: LineType;
  description: string;
  part_number: string | null;
  part_id?: string | null;
  quantity: number;
  unit_price_pence: number;
  vat_rate_bp: number;
  line_total_pence?: number;
  vat_pence?: number;
};

export type Estimate = {
  id: string;
  kind: "estimate";
  invoice_number: string | null;
  job_id: string | null;
  customer_id: string;
  vehicle_id: string;
  customer_name: string;
  customer_address: string | null;
  customer_email: string | null;
  customer_phone: string | null;
  vehicle_reg: string;
  vehicle_make_model: string | null;
  mileage: number | null;
  business_snapshot: Record<string, unknown> | null;
  issue_date: string | null;
  due_date: string | null;
  status: "draft" | "issued" | "void";
  subtotal_pence: number;
  discount_pence: number;
  vat_total_pence: number;
  total_pence: number;
  notes: string | null;
  approved_at: string | null;
  approved_by_name: string | null;
  approval_signature_path: string | null;
  declined_at: string | null;
  decline_reason: string | null;
  created_at: string;
};

const TZ = "Europe/London";

export function formatDate(iso: string | null | undefined, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" }) {
  if (!iso) return "—";
  const d = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(`${iso}T12:00:00Z`) : new Date(iso);
  return new Intl.DateTimeFormat("en-GB", { timeZone: TZ, ...opts }).format(d);
}

export function formatDateTime(iso: string | null | undefined) {
  return formatDate(iso, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function formatMileage(n: number | null | undefined, unit: "mi" | "km" | null = "mi") {
  if (n === null || n === undefined) return "—";
  return `${new Intl.NumberFormat("en-GB").format(n)} ${unit === "km" ? "km" : "miles"}`;
}

export function vehicleTitle(v: Pick<Vehicle, "make" | "model">) {
  return [v.make, v.model].filter(Boolean).join(" ") || "Unknown vehicle";
}

/** Whole days from today (London) to a YYYY-MM-DD date. Negative = in the past. */
export function daysUntil(isoDate: string | null) {
  if (!isoDate) return null;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());
  return Math.round((Date.parse(`${isoDate}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
}

/** Phone numbers are matched on digits only. */
export function phoneDigits(s: string) {
  return s.replace(/\D/g, "");
}

/** Minutes London is ahead of UTC at a given instant (0 in winter, 60 in summer). */
function londonOffsetMinutes(at: number) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: TZ,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(new Date(at));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"));
  return Math.round((asUtc - Math.floor(at / 60_000) * 60_000) / 60_000);
}

/** "2026-12-05T17:00" typed on the shop floor (London time) to an ISO instant. */
export function londonLocalToIso(local: string | null): string | null {
  if (!local || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local)) return null;
  const guess = Date.parse(`${local}:00Z`);
  if (Number.isNaN(guess)) return null;
  const first = guess - londonOffsetMinutes(guess) * 60_000;
  return new Date(guess - londonOffsetMinutes(first) * 60_000).toISOString();
}

/** ISO instant to the value a datetime-local input expects, in London time. */
export function isoToLondonLocal(iso: string | null): string {
  if (!iso) return "";
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "";
  return new Date(t + londonOffsetMinutes(t) * 60_000).toISOString().slice(0, 16);
}

/** True when an instant has passed. */
export function isPast(iso: string) {
  return new Date(iso).getTime() < Date.now();
}

/** London calendar date (YYYY-MM-DD) for an instant. */
export function londonDate(at: Date | string = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(typeof at === "string" ? new Date(at) : at);
}

/** "Today", "Yesterday", or "Thu 4 Dec" (with the year if it isn't this year). */
export function friendlyDay(iso: string | null | undefined) {
  if (!iso) return "—";
  const day = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso : londonDate(iso);
  const diff = daysUntil(day);
  if (diff === 0) return "Today";
  if (diff === -1) return "Yesterday";
  if (diff === 1) return "Tomorrow";
  const sameYear = day.slice(0, 4) === londonDate().slice(0, 4);
  return formatDate(day, sameYear ? { weekday: "short", day: "numeric", month: "short" } : { day: "numeric", month: "short", year: "numeric" });
}

export type InvoiceStatus = "draft" | "issued" | "part_paid" | "paid" | "void" | "refunded";

export type Invoice = Omit<Estimate, "kind" | "status"> & {
  kind: "invoice";
  status: InvoiceStatus;
  amount_paid_pence: number;
  balance_due_pence: number;
  paid_at: string | null;
  void_reason: string | null;
  voided_at: string | null;
  public_token: string;
  refunded_pence: number;
};

export type Payment = {
  id: string;
  amount_pence: number;
  method: "card_sumup" | "card_manual" | "cash" | "bank_transfer";
  status: "pending" | "successful" | "failed" | "cancelled" | "refunded" | "part_refunded";
  paid_at: string | null;
  cash_tendered_pence: number | null;
  card_type: string | null;
  last_4: string | null;
  refunded_pence: number;
  failure_reason: string | null;
  manual_reference: string | null;
  sumup_transaction_code: string | null;
  created_at: string;
};

export type Refund = {
  id: string;
  payment_id: string;
  amount_pence: number;
  reason: string;
  status: "pending" | "successful" | "failed";
  failure_reason: string | null;
  created_at: string;
};

export const PAYMENT_METHOD_LABELS: Record<Payment["method"], string> = {
  card_sumup: "Card",
  card_manual: "Card (other terminal)",
  cash: "Cash",
  bank_transfer: "Bank transfer",
};

export type MotResult = "pass" | "pass_advisories" | "fail";
export const MOT_RESULT_LABELS: Record<MotResult, string> = { pass: "Pass", pass_advisories: "Pass with advisories", fail: "Fail" };
export type MotRecord = {
  id: string;
  job_id: string;
  vehicle_id: string;
  test_date: string;
  result: MotResult;
  expiry_date: string | null;
  mileage: number | null;
  certificate_number: string | null;
  advisories: string | null;
  failure_reasons: string | null;
  tester: string | null;
  created_at: string;
};

// ---- Parts stock ------------------------------------------------------------
export type Part = {
  id: string;
  name: string;
  part_number: string | null;
  supplier: string | null;
  location: string | null;
  cost_pence: number | null;
  sell_pence: number;
  vat_rate_bp: number | null;
  qty_in_stock: number;
  low_stock_at: number;
  active: boolean;
  created_at: string;
  updated_at: string;
};

export type StockReason = "opening" | "received" | "sold" | "returned" | "adjustment" | "count";
export type StockMovement = {
  id: number;
  part_id: string;
  change: number;
  reason: StockReason;
  invoice_id: string | null;
  note: string | null;
  qty_after: number | null;
  created_by: string | null;
  created_at: string;
};

export const STOCK_REASON_LABELS: Record<StockReason, string> = {
  opening: "Opening stock",
  received: "Goods in",
  sold: "Used on invoice",
  returned: "Back from void invoice",
  adjustment: "Correction",
  count: "Stock count",
};

/** Out of stock, or at/below the reorder level. */
export function stockLevel(p: Pick<Part, "qty_in_stock" | "low_stock_at">): "out" | "low" | "ok" {
  const q = Number(p.qty_in_stock);
  if (q <= 0) return "out";
  if (q <= Number(p.low_stock_at)) return "low";
  return "ok";
}

export const formatQty = (n: number | string) => {
  const v = Number(n);
  return Number.isInteger(v) ? String(v) : v.toFixed(2).replace(/0$/, "");
};
