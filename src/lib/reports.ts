import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { londonDate, type Payment } from "@/lib/records";

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export function isDay(s: string | null | undefined): s is string {
  if (!s || !DAY.test(s)) return false;
  const d = new Date(`${s}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/** The instant London's day `day` starts (handles BST). */
export function londonDayStart(day: string): Date {
  for (const off of ["+01:00", "+00:00"]) {
    const d = new Date(`${day}T00:00:00${off}`);
    if (londonDate(d) === day) return d;
  }
  return new Date(`${day}T00:00:00Z`);
}

export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** [start, end) of a London day, as ISO instants. */
export function londonDayBounds(day: string) {
  return { start: londonDayStart(day).toISOString(), end: londonDayStart(addDays(day, 1)).toISOString() };
}

/** Midnight in London, n days ago. */
export function londonMidnight(daysAgo: number) {
  return londonDayStart(addDays(londonDate(), -daysAgo)).toISOString();
}

export type MethodKey = "card" | "cash" | "bank_transfer";
export const METHOD_OF: Record<Payment["method"], MethodKey> = { card_sumup: "card", card_manual: "card", cash: "cash", bank_transfer: "bank_transfer" };
export const METHOD_KEY_LABELS: Record<MethodKey, string> = { card: "Card", cash: "Cash", bank_transfer: "Bank transfer" };

export type DayPayment = {
  id: string;
  amount_pence: number;
  method: Payment["method"];
  status: string;
  paid_at: string;
  reg: string;
  customer_name: string;
  card_type: string | null;
  last_4: string | null;
  sumup_transaction_code: string | null;
  sumup_transaction_id: string | null;
  manual_reference: string | null;
  invoice: { id: string; invoice_number: string | null } | null;
};
export type DayRefund = { id: string; amount_pence: number; method: Payment["method"] | null; completed_at: string | null; created_at: string; reason: string | null; payment: { reg: string; invoice: { invoice_number: string | null } | null } | null };

export type DayReport = {
  day: string;
  payments: DayPayment[];
  refunds: DayRefund[];
  byMethod: Record<MethodKey, { gross: number; refunds: number; net: number; count: number }>;
  gross: number;
  refunded: number;
  net: number;
  issued: { count: number; total: number; vat: number };
  voided: { count: number; total: number };
  owedNow: { count: number; total: number };
  failedCard: number;
};

const TAKEN = ["successful", "part_refunded", "refunded"];

/** Everything the Z-report needs for one London day. */
export async function loadDayReport(supabase: SupabaseClient, day: string): Promise<DayReport> {
  const { start, end } = londonDayBounds(day);
  const [{ data: pays }, { data: refs }, { data: issued }, { data: voided }, { data: owed }, { count: failed }] = await Promise.all([
    supabase
      .from("payments")
      .select("id, amount_pence, method, status, paid_at, reg, customer_name, card_type, last_4, sumup_transaction_code, sumup_transaction_id, manual_reference, invoice:invoices(id, invoice_number)")
      .in("status", TAKEN)
      .gte("paid_at", start)
      .lt("paid_at", end)
      .order("paid_at"),
    supabase
      .from("refunds")
      .select("id, amount_pence, method, completed_at, created_at, reason, status, payment:payments(reg, invoice:invoices(invoice_number))")
      .eq("status", "successful")
      .gte("completed_at", start)
      .lt("completed_at", end)
      .order("completed_at"),
    supabase.from("invoices").select("total_pence, vat_total_pence").eq("kind", "invoice").eq("issue_date", day).neq("status", "draft"),
    supabase.from("invoices").select("total_pence").eq("kind", "invoice").gte("voided_at", start).lt("voided_at", end),
    supabase.from("invoices").select("balance_due_pence").eq("kind", "invoice").in("status", ["issued", "part_paid"]),
    supabase.from("payments").select("id", { count: "exact", head: true }).in("status", ["failed", "cancelled"]).gte("created_at", start).lt("created_at", end),
  ]);
  const payments = (pays ?? []) as unknown as DayPayment[];
  const refunds = (refs ?? []) as unknown as DayRefund[];
  const byMethod = { card: { gross: 0, refunds: 0, net: 0, count: 0 }, cash: { gross: 0, refunds: 0, net: 0, count: 0 }, bank_transfer: { gross: 0, refunds: 0, net: 0, count: 0 } };
  for (const p of payments) {
    const m = byMethod[METHOD_OF[p.method]];
    m.gross += p.amount_pence;
    m.count += 1;
  }
  for (const r of refunds) byMethod[METHOD_OF[r.method ?? "cash"]].refunds += r.amount_pence;
  for (const m of Object.values(byMethod)) m.net = m.gross - m.refunds;
  const gross = payments.reduce((a, p) => a + p.amount_pence, 0);
  const refunded = refunds.reduce((a, r) => a + r.amount_pence, 0);
  return {
    day,
    payments,
    refunds,
    byMethod,
    gross,
    refunded,
    net: gross - refunded,
    issued: { count: (issued ?? []).length, total: (issued ?? []).reduce((a, i) => a + i.total_pence, 0), vat: (issued ?? []).reduce((a, i) => a + i.vat_total_pence, 0) },
    voided: { count: (voided ?? []).length, total: (voided ?? []).reduce((a, i) => a + i.total_pence, 0) },
    owedNow: { count: (owed ?? []).length, total: (owed ?? []).reduce((a, i) => a + i.balance_due_pence, 0) },
    failedCard: failed ?? 0,
  };
}

/** CSV with a BOM so Excel opens £ signs correctly. */
export function toCsv(header: string[], rows: (string | number | null | undefined)[][]): string {
  const cell = (v: string | number | null | undefined) => {
    if (v === null || v === undefined) return "";
    let s = String(v);
    // Stop spreadsheet formula injection from customer-typed text.
    if (typeof v === "string" && /^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return "﻿" + [header, ...rows].map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}

export const penceToCsv = (p: number | null | undefined) => (p === null || p === undefined ? "" : (p / 100).toFixed(2));
