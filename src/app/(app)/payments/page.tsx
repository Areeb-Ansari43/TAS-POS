import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { BanknoteIcon, Building2Icon, ChevronRightIcon, CreditCardIcon, ReceiptIcon, Undo2Icon } from "lucide-react";
import { PageHeader } from "@/components/shell/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { Plate } from "@/components/brand/plate";
import { EmptyState } from "@/components/records/empty-state";
import { CountUp } from "@/components/motion/count-up";
import { requireStaff } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { formatPence } from "@/lib/money";
import { formatDateTime, londonDate, PAYMENT_METHOD_LABELS, type Payment } from "@/lib/records";
import { cn } from "@/lib/utils";
import { Count } from "../jobs/category-menu";
import { LiveRefresh } from "../jobs/live-refresh";

export const metadata: Metadata = { title: "Payments" };

const RANGES = [
  { key: "today", label: "Today", days: 0 },
  { key: "week", label: "7 days", days: 6 },
  { key: "month", label: "30 days", days: 29 },
] as const;
const METHODS = [
  { key: "all", label: "All", methods: null },
  { key: "card", label: "Card", methods: ["card_sumup", "card_manual"] },
  { key: "cash", label: "Cash", methods: ["cash"] },
  { key: "transfer", label: "Bank transfer", methods: ["bank_transfer"] },
] as const;
type RangeKey = (typeof RANGES)[number]["key"];
type MethodKey = (typeof METHODS)[number]["key"];

type Row = Payment & { reg: string; customer_name: string; invoice: { id: string; invoice_number: string | null } | null };

const STATUS_TEXT: Record<string, string> = {
  pending: "Waiting on reader",
  failed: "Declined",
  cancelled: "Cancelled",
  part_refunded: "Part refunded",
  refunded: "Refunded",
};

type SP = { range?: string; method?: string };

export default function PaymentsPage({ searchParams }: { searchParams: Promise<SP> }) {
  return (
    <div className="animate-rise">
      <PageHeader eyebrow="Money in" title="Payments" description="Every card, cash and bank transfer payment, with refunds. Card payments only count once SumUp confirms them." />
      <Suspense fallback={<Skeleton className="h-[60vh] rounded-2xl" />}>
        <Payments searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

/** Midnight in London, n days ago, as an ISO instant. */
function londonMidnight(daysAgo: number) {
  const day = londonDate(new Date(Date.now() - daysAgo * 86_400_000));
  // London is UTC+0 or +1: take the later of the two candidates that is still that London day.
  for (const off of ["+01:00", "+00:00"]) {
    const d = new Date(`${day}T00:00:00${off}`);
    if (londonDate(d) === day) return d.toISOString();
  }
  return new Date(`${day}T00:00:00Z`).toISOString();
}

async function Payments({ searchParams }: { searchParams: Promise<SP> }) {
  await requireStaff();
  const sp = await searchParams;
  const range = RANGES.find((r) => r.key === sp.range) ?? RANGES[0];
  const method = METHODS.find((m) => m.key === sp.method) ?? METHODS[0];
  const since = londonMidnight(range.days);
  const supabase = await createClient();

  const { data } = await supabase
    .from("payments")
    .select("id, amount_pence, method, status, paid_at, cash_tendered_pence, card_type, last_4, refunded_pence, failure_reason, manual_reference, sumup_transaction_code, created_at, reg, customer_name, invoice:invoices(id, invoice_number)")
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(500);
  const all = (data ?? []) as unknown as Row[];
  const taken = all.filter((p) => ["successful", "part_refunded", "refunded"].includes(p.status));

  const net = (ps: Row[]) => ps.reduce((n, p) => n + p.amount_pence - p.refunded_pence, 0);
  const byMethod = {
    card: net(taken.filter((p) => p.method === "card_sumup" || p.method === "card_manual")),
    cash: net(taken.filter((p) => p.method === "cash")),
    transfer: net(taken.filter((p) => p.method === "bank_transfer")),
  };
  const refunded = taken.reduce((n, p) => n + p.refunded_pence, 0);
  const counts = Object.fromEntries(
    METHODS.map((m) => [m.key, m.methods ? all.filter((p) => (m.methods as readonly string[]).includes(p.method)).length : all.length]),
  ) as Record<MethodKey, number>;
  const rows = method.methods ? all.filter((p) => (method.methods as readonly string[]).includes(p.method)) : all;

  const href = (r: RangeKey, m: MethodKey) => `/payments?range=${r}&method=${m}`;
  const tiles = [
    { label: "Taken", value: byMethod.card + byMethod.cash + byMethod.transfer, icon: ReceiptIcon, tone: "text-primary" },
    { label: "Card", value: byMethod.card, icon: CreditCardIcon, tone: "text-sky-300" },
    { label: "Cash", value: byMethod.cash, icon: BanknoteIcon, tone: "text-success" },
    { label: "Bank transfer", value: byMethod.transfer, icon: Building2Icon, tone: "text-violet-300" },
  ];

  return (
    <>
      <LiveRefresh />
      <div className="mb-5 flex flex-wrap gap-1.5">
        {RANGES.map((r) => (
          <Link
            key={r.key}
            href={href(r.key, method.key)}
            className={cn(
              "inline-flex h-10 items-center rounded-full border px-4 text-sm font-semibold transition-colors",
              range.key === r.key ? "border-primary/50 bg-primary/12 text-primary" : "text-muted-foreground hover:bg-accent hover:text-foreground",
            )}
          >
            {r.label}
          </Link>
        ))}
      </div>

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map((t, i) => (
          <div key={t.label} className="animate-rise rounded-2xl border bg-card p-5 hairline-top" style={{ animationDelay: `${i * 60}ms` }}>
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <t.icon className={cn("size-4", t.tone)} /> {t.label}
            </p>
            <p className={cn("mt-1 font-display text-3xl font-extrabold tabular-nums", i === 0 && "text-primary")}>
              <CountUp value={t.value} money />
            </p>
          </div>
        ))}
      </div>
      {refunded > 0 && (
        <p className="mb-4 flex items-center gap-2 text-sm text-destructive">
          <Undo2Icon className="size-4" /> {formatPence(refunded)} refunded in this period (already taken off the totals).
        </p>
      )}

      <nav aria-label="Filter by method" className="mb-4 flex flex-wrap gap-1.5">
        {METHODS.map((m) => (
          <Link
            key={m.key}
            href={href(range.key, m.key)}
            className={cn(
              "inline-flex h-10 items-center gap-2 rounded-full border px-3.5 text-sm font-semibold transition-colors",
              method.key === m.key ? "border-primary/50 bg-primary/12 text-primary" : "text-muted-foreground hover:bg-accent hover:text-foreground",
            )}
          >
            {m.label} <Count n={counts[m.key]} active={method.key === m.key} />
          </Link>
        ))}
      </nav>

      {!rows.length ? (
        <EmptyState icon={CreditCardIcon} title="No payments in this period" description="Payments appear here as soon as they're taken on an invoice." />
      ) : (
        <ul className="grid gap-2">
          {rows.map((p, i) => {
            const ok = ["successful", "part_refunded", "refunded"].includes(p.status);
            const Icon = p.method === "cash" ? BanknoteIcon : p.method === "bank_transfer" ? Building2Icon : CreditCardIcon;
            return (
              <li key={p.id} className="animate-rise" style={{ animationDelay: `${Math.min(i, 12) * 30}ms` }}>
                <Link
                  href={p.invoice ? `/invoices/${p.invoice.id}` : "#"}
                  className={cn("group flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border bg-card p-4 transition-all hover:-translate-y-0.5 hover:border-primary/40", !ok && "opacity-60")}
                >
                  <span className={cn("grid size-10 place-items-center rounded-xl", ok ? "bg-success/10 text-success" : "bg-white/5 text-muted-foreground")}>
                    <Icon className="size-5" />
                  </span>
                  <Plate reg={p.reg} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 font-semibold">
                      <span className="truncate">{p.customer_name}</span>
                      {p.invoice?.invoice_number && <span className="rounded-md bg-white/5 px-1.5 py-0.5 font-mono text-xs text-muted-foreground">{p.invoice.invoice_number}</span>}
                    </p>
                    <p className="truncate text-sm text-muted-foreground">
                      {PAYMENT_METHOD_LABELS[p.method]}
                      {p.card_type && ` · ${p.card_type}${p.last_4 ? ` •••• ${p.last_4}` : ""}`}
                      {p.manual_reference && ` · ref ${p.manual_reference}`} · {formatDateTime(p.paid_at ?? p.created_at)}
                      {p.failure_reason && !ok && ` · ${p.failure_reason}`}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    {STATUS_TEXT[p.status] && (
                      <span className={cn("rounded-full border px-2.5 py-0.5 text-xs font-semibold", p.status === "pending" ? "border-warning/40 text-warning" : p.status.includes("refund") ? "border-destructive/40 text-destructive" : "text-muted-foreground")}>
                        {STATUS_TEXT[p.status]}
                        {p.refunded_pence > 0 && ` ${formatPence(p.refunded_pence)}`}
                      </span>
                    )}
                    <span className={cn("font-display text-xl font-bold tabular-nums", !ok && "line-through")}>{formatPence(p.amount_pence)}</span>
                    <ChevronRightIcon className="size-5 text-muted-foreground transition-transform group-hover:translate-x-1" />
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
