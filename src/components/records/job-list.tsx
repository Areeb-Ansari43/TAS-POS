import Link from "next/link";
import { ChevronRightIcon } from "lucide-react";
import { Plate } from "@/components/brand/plate";
import { JobStatusBadge, KeepBadge } from "@/components/records/job-status";
import { InvoiceStatusBadge } from "@/components/records/invoice-status";
import type { JobStatus } from "@/lib/jobs";
import { friendlyDay } from "@/lib/records";
import { cn } from "@/lib/utils";

export type JobInvoiceSummary = { id: string; kind: string; status: string; total_pence: number; balance_due_pence: number };

export type JobListItem = {
  id: string;
  job_number: string;
  status: JobStatus;
  fault_description: string | null;
  date_in: string;
  keep_until?: string | null;
  is_mot?: boolean;
  vehicle?: { reg: string; make: string | null; model: string | null } | null;
  customer?: { name: string } | null;
  invoices?: JobInvoiceSummary[] | null;
};

export const JOB_LIST_SELECT =
  "id, job_number, status, fault_description, date_in, keep_until, is_mot, vehicle:vehicles(reg, make, model), customer:customers(name), invoices(id, kind, status, total_pence, balance_due_pence)";

/** The job's live invoice, if it has one. */
export function liveInvoice(j: JobListItem) {
  return (j.invoices ?? []).find((i) => i.kind === "invoice" && i.status !== "void") ?? null;
}

/** Rows of job cards, used on the jobs list, customer and vehicle pages. Rows rise in one after another. */
export function JobList({ jobs, show = "both", className }: { jobs: JobListItem[]; show?: "both" | "vehicle" | "customer"; className?: string }) {
  return (
    <ul className={cn("grid gap-2", className)}>
      {jobs.map((j, i) => {
        const inv = liveInvoice(j);
        return (
          <li key={j.id} className="animate-rise" style={{ animationDelay: `${Math.min(i, 12) * 35}ms` }}>
            <Link
              href={`/jobs/${j.id}`}
              className="group grid min-h-[4.5rem] grid-cols-[auto_1fr_auto] items-center gap-x-4 gap-y-1 rounded-xl border bg-card px-4 py-3 transition-[transform,background-color,border-color,box-shadow] duration-200 ease-[var(--ease-out)] hover:-translate-y-px hover:border-white/15 hover:bg-accent hover:shadow-[0_10px_30px_-18px_var(--primary)] focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none active:scale-[0.99]"
            >
              {show !== "customer" && j.vehicle ? <Plate reg={j.vehicle.reg} size="sm" /> : <span className="font-mono text-sm text-muted-foreground">{j.job_number}</span>}
              <div className="min-w-0">
                <p className="flex min-w-0 items-center gap-2 font-semibold">
                  <span className="truncate">
                    {show === "customer" || !j.vehicle
                      ? (j.fault_description ?? "No description")
                      : [j.vehicle.make, j.vehicle.model].filter(Boolean).join(" ") || "Vehicle"}
                    {show === "both" && j.customer && <span className="font-normal text-muted-foreground"> · {j.customer.name}</span>}
                  </span>
                  {show !== "customer" && (
                    <span className="shrink-0 rounded-md bg-white/6 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-muted-foreground">{j.job_number}</span>
                  )}
                </p>
                <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                  <span>In {friendlyDay(j.date_in)}</span>
                  {j.is_mot && <span className="rounded-md bg-emerald-400/15 px-1.5 py-0.5 text-[11px] font-bold tracking-wider text-emerald-300 uppercase">MOT</span>}
                  {show !== "customer" && j.fault_description && <span className="max-w-[28ch] truncate">{j.fault_description}</span>}
                  <KeepBadge keepUntil={j.keep_until ?? null} status={j.status} />
                </p>
              </div>
              <div className="flex items-center gap-2">
                {inv ? <InvoiceStatusBadge status={inv.status} balance={inv.balance_due_pence} total={inv.total_pence} /> : null}
                <JobStatusBadge status={j.status} />
                <ChevronRightIcon className="size-5 text-muted-foreground transition-transform duration-200 group-hover:translate-x-0.5" />
              </div>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
