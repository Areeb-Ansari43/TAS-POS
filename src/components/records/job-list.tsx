import Link from "next/link";
import { ChevronRightIcon } from "lucide-react";
import { Plate } from "@/components/brand/plate";
import { JobStatusBadge, PromisedBadge } from "@/components/records/job-status";
import type { JobStatus } from "@/lib/jobs";
import { formatDate } from "@/lib/records";

export type JobListItem = {
  id: string;
  job_number: string;
  status: JobStatus;
  fault_description: string | null;
  date_in: string;
  promised_at: string | null;
  vehicle?: { reg: string; make: string | null; model: string | null } | null;
  customer?: { name: string } | null;
};

/** Compact rows of job cards, used on customer and vehicle pages and the list view. */
export function JobList({ jobs, show = "both" }: { jobs: JobListItem[]; show?: "both" | "vehicle" | "customer" }) {
  return (
    <ul className="grid gap-2">
      {jobs.map((j) => (
        <li key={j.id}>
          <Link
            href={`/jobs/${j.id}`}
            className="grid min-h-16 grid-cols-[auto_1fr_auto] items-center gap-x-4 gap-y-1 rounded-xl border bg-card px-4 py-3 transition-colors hover:border-white/15 hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            {show !== "customer" && j.vehicle ? <Plate reg={j.vehicle.reg} size="sm" /> : <span className="font-mono text-sm text-muted-foreground">{j.job_number}</span>}
            <div className="min-w-0">
              <p className="truncate font-semibold">
                {show === "customer" || !j.vehicle
                  ? (j.fault_description ?? "No description")
                  : [j.vehicle.make, j.vehicle.model].filter(Boolean).join(" ") || "Vehicle"}
                {show === "both" && j.customer && <span className="font-normal text-muted-foreground"> · {j.customer.name}</span>}
              </p>
              <p className="flex flex-wrap items-center gap-x-3 truncate text-sm text-muted-foreground">
                {show !== "customer" && <span className="font-mono">{j.job_number}</span>}
                <span>In {formatDate(j.date_in)}</span>
                {show !== "customer" && j.fault_description && <span className="truncate">{j.fault_description}</span>}
                <PromisedBadge promisedAt={j.promised_at} status={j.status} />
              </p>
            </div>
            <div className="flex items-center gap-2">
              <JobStatusBadge status={j.status} />
              <ChevronRightIcon className="size-5 text-muted-foreground" />
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}
