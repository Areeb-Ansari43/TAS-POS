import Link from "next/link";
import { ChevronRightIcon, PartyPopperIcon } from "lucide-react";
import { Plate } from "@/components/brand/plate";
import { EmptyState } from "@/components/records/empty-state";
import { CountUp } from "@/components/motion/count-up";
import { requireStaff } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { formatPence } from "@/lib/money";
import { formatDate, londonDate } from "@/lib/records";
import { cn } from "@/lib/utils";

type Row = { id: string; invoice_number: string | null; customer_name: string; customer_phone: string | null; vehicle_reg: string; issue_date: string | null; due_date: string | null; total_pence: number; balance_due_pence: number; status: string };

const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);

/** Issued invoices with money still owed, most overdue first. */
export async function Unpaid() {
  await requireStaff();
  const supabase = await createClient();
  const { data } = await supabase
    .from("invoices")
    .select("id, invoice_number, customer_name, customer_phone, vehicle_reg, issue_date, due_date, total_pence, balance_due_pence, status")
    .eq("kind", "invoice")
    .in("status", ["issued", "part_paid"])
    .order("due_date", { ascending: true, nullsFirst: false })
    .limit(300);
  const rows = (data ?? []) as Row[];
  const today = londonDate();
  if (!rows.length) return <EmptyState icon={PartyPopperIcon} title="Nobody owes us" description="Every issued invoice is paid." />;

  const overdue = rows.filter((r) => r.due_date && r.due_date < today);
  const buckets = [
    { label: "Not due yet", n: rows.filter((r) => !r.due_date || r.due_date >= today) },
    { label: "1–30 days late", n: overdue.filter((r) => daysBetween(r.due_date!, today) <= 30) },
    { label: "31–60 days late", n: overdue.filter((r) => daysBetween(r.due_date!, today) > 30 && daysBetween(r.due_date!, today) <= 60) },
    { label: "Over 60 days", n: overdue.filter((r) => daysBetween(r.due_date!, today) > 60) },
  ];
  return (
    <div className="grid gap-6">
      <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {buckets.map((b, i) => (
          <li key={b.label} className={cn("animate-rise rounded-2xl border bg-card p-4 hairline-top", i > 0 && b.n.length && "border-warning/30")} style={{ animationDelay: `${i * 60}ms` }}>
            <p className="text-xs font-semibold text-muted-foreground">
              {b.label} · {b.n.length}
            </p>
            <CountUp value={b.n.reduce((a, r) => a + r.balance_due_pence, 0)} money className={cn("mt-1 block font-display text-2xl font-extrabold", i > 1 && b.n.length && "text-destructive", i === 1 && b.n.length && "text-warning")} />
          </li>
        ))}
      </ul>
      <ul className="grid gap-2">
        {rows.map((r, i) => {
          const late = r.due_date && r.due_date < today ? daysBetween(r.due_date, today) : 0;
          return (
            <li key={r.id} className="animate-rise" style={{ animationDelay: `${Math.min(i, 12) * 30}ms` }}>
              <Link href={`/invoices/${r.id}`} className="group flex flex-wrap items-center gap-4 rounded-xl border bg-card px-4 py-3 transition-[transform,background-color,border-color] duration-200 hover:-translate-y-px hover:border-white/15 hover:bg-accent">
                <Plate reg={r.vehicle_reg} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">
                    {r.customer_name} <span className="font-mono text-sm text-muted-foreground">{r.invoice_number}</span>
                  </p>
                  <p className="text-sm text-muted-foreground">
                    Issued {formatDate(r.issue_date)}
                    {r.customer_phone && ` · ${r.customer_phone}`}
                  </p>
                </div>
                <span className={cn("rounded-full px-2.5 py-1 text-xs font-bold", late > 30 ? "bg-destructive/15 text-destructive" : late > 0 ? "bg-warning/15 text-warning" : "bg-white/6 text-muted-foreground")}>
                  {late > 0 ? `${late} ${late === 1 ? "day" : "days"} late` : r.due_date ? `Due ${formatDate(r.due_date)}` : "Due on receipt"}
                </span>
                <span className="font-display text-xl font-extrabold tabular-nums">{formatPence(r.balance_due_pence)}</span>
                <ChevronRightIcon className="size-5 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
