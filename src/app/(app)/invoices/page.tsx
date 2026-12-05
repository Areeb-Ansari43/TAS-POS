import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ChevronRightIcon, FileTextIcon, SearchIcon } from "lucide-react";
import { PageHeader } from "@/components/shell/page-header";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Plate } from "@/components/brand/plate";
import { EmptyState } from "@/components/records/empty-state";
import { InvoiceStatusBadge } from "@/components/records/invoice-status";
import { CountUp } from "@/components/motion/count-up";
import { requireStaff } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { formatPence } from "@/lib/money";
import { friendlyDay } from "@/lib/records";
import { cn } from "@/lib/utils";
import { Count } from "../jobs/category-menu";
import { LiveRefresh } from "../jobs/live-refresh";

export const metadata: Metadata = { title: "Invoices" };

const FILTERS = [
  { key: "all", label: "All", statuses: null },
  { key: "unpaid", label: "Unpaid", statuses: ["issued", "part_paid"] },
  { key: "paid", label: "Paid", statuses: ["paid"] },
  { key: "draft", label: "Drafts", statuses: ["draft"] },
  { key: "void", label: "Void", statuses: ["void", "refunded"] },
] as const;
type FilterKey = (typeof FILTERS)[number]["key"];
const isFilter = (s: string | undefined): s is FilterKey => FILTERS.some((f) => f.key === s);

type Row = {
  id: string;
  invoice_number: string | null;
  status: string;
  customer_name: string;
  vehicle_reg: string;
  vehicle_make_model: string | null;
  issue_date: string | null;
  created_at: string;
  total_pence: number;
  balance_due_pence: number;
  job: { job_number: string } | null;
};

type SP = { show?: string; q?: string };

export default function InvoicesPage({ searchParams }: { searchParams: Promise<SP> }) {
  return (
    <div className="animate-rise">
      <PageHeader eyebrow="Money" title="Invoices" description="Every invoice stays here. Open one to take payment, print it, or show the customer the QR code." />
      <Suspense fallback={<Skeleton className="h-[60vh] rounded-2xl" />}>
        <Invoices searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Invoices({ searchParams }: { searchParams: Promise<SP> }) {
  await requireStaff();
  const sp = await searchParams;
  const show: FilterKey = isFilter(sp.show) ? sp.show : "all";
  const q = (sp.q ?? "").trim().slice(0, 60);
  const supabase = await createClient();

  const { data: all } = await supabase.from("invoices").select("status, balance_due_pence").eq("kind", "invoice");
  const counts = Object.fromEntries(FILTERS.map((f) => [f.key, 0])) as Record<FilterKey, number>;
  let outstanding = 0;
  for (const r of all ?? []) {
    counts.all += 1;
    for (const f of FILTERS) if (f.statuses && (f.statuses as readonly string[]).includes(r.status)) counts[f.key] += 1;
    if (r.status === "issued" || r.status === "part_paid") outstanding += r.balance_due_pence;
  }

  let query = supabase
    .from("invoices")
    .select("id, invoice_number, status, customer_name, vehicle_reg, vehicle_make_model, issue_date, created_at, total_pence, balance_due_pence, job:jobs(job_number)")
    .eq("kind", "invoice");
  const filter = FILTERS.find((f) => f.key === show)!;
  if (filter.statuses) query = query.in("status", filter.statuses as unknown as string[]);
  if (q) {
    const safe = q.replace(/[%,()*]/g, " ");
    const reg = safe.toUpperCase().replace(/[^A-Z0-9]/g, "");
    query = query.or([`invoice_number.ilike.%${safe}%`, `customer_name.ilike.%${safe}%`, ...(reg.length >= 2 ? [`vehicle_reg.like.%${reg}%`] : [])].join(","));
  }
  const { data } = await query.order("created_at", { ascending: false }).limit(200);
  const rows = (data ?? []) as unknown as Row[];

  return (
    <>
      <LiveRefresh />
      <Link
        href="/invoices?show=unpaid"
        className="group mb-6 flex items-center justify-between gap-4 rounded-2xl border bg-card p-5 transition-colors hairline-top hover:border-primary/40 sm:p-6"
      >
        <div>
          <p className="text-sm text-muted-foreground">Waiting to be paid</p>
          <p className="font-display text-4xl font-extrabold tabular-nums text-primary sm:text-5xl">
            <CountUp value={outstanding} money />
          </p>
        </div>
        <span className="text-sm font-semibold text-muted-foreground group-hover:text-foreground">
          {counts.unpaid} unpaid <ChevronRightIcon className="inline size-4 transition-transform group-hover:translate-x-1" />
        </span>
      </Link>

      <div className="mb-6 flex flex-wrap items-center gap-3">
        <nav aria-label="Filter invoices" className="flex flex-wrap gap-1.5">
          {FILTERS.map((f) => (
            <Link
              key={f.key}
              href={f.key === "all" ? `/invoices${q ? `?q=${encodeURIComponent(q)}` : ""}` : `/invoices?show=${f.key}${q ? `&q=${encodeURIComponent(q)}` : ""}`}
              aria-current={show === f.key ? "page" : undefined}
              className={cn(
                "inline-flex h-10 items-center gap-2 rounded-full border px-3.5 text-sm font-semibold transition-colors",
                show === f.key ? "border-primary/50 bg-primary/12 text-primary" : "text-muted-foreground hover:bg-accent hover:text-foreground",
              )}
            >
              {f.label} <Count n={counts[f.key]} active={show === f.key} />
            </Link>
          ))}
        </nav>
        <form className="relative ml-auto w-full max-w-xs" action="/invoices">
          {show !== "all" && <input type="hidden" name="show" value={show} />}
          <SearchIcon className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input name="q" defaultValue={q} placeholder="Invoice number, reg or name" className="h-11 pl-10" aria-label="Search invoices" />
        </form>
      </div>

      {!rows.length ? (
        <EmptyState
          icon={FileTextIcon}
          title={q ? `No invoices match “${q}”` : show === "all" ? "No invoices yet" : `No ${filter.label.toLowerCase()} invoices`}
          description="Invoices are made from a job card: open the job and press Complete job."
        />
      ) : (
        <ul className="grid gap-2">
          {rows.map((r, i) => (
            <li key={r.id} className="animate-rise" style={{ animationDelay: `${Math.min(i, 12) * 35}ms` }}>
              <Link
                href={`/invoices/${r.id}`}
                className="group flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border bg-card p-4 transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-[0_10px_40px_-20px_var(--color-primary)]"
              >
                <Plate reg={r.vehicle_reg} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 font-semibold">
                    <span className="truncate">{r.customer_name}</span>
                    <span className="rounded-md bg-white/5 px-1.5 py-0.5 font-mono text-xs text-muted-foreground">{r.invoice_number ?? "Draft"}</span>
                    {r.job && <span className="font-mono text-xs text-muted-foreground">{r.job.job_number}</span>}
                  </p>
                  <p className="truncate text-sm text-muted-foreground">
                    {r.vehicle_make_model ?? "Vehicle"} · {friendlyDay(r.issue_date ?? r.created_at)}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-display text-xl font-bold tabular-nums">{formatPence(r.total_pence)}</span>
                  <InvoiceStatusBadge status={r.status} total={r.total_pence} balance={r.balance_due_pence} />
                  <ChevronRightIcon className="size-5 text-muted-foreground transition-transform group-hover:translate-x-1" />
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
