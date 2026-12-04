import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ClipboardListIcon, ClipboardPlusIcon, KanbanSquareIcon, ListIcon, SearchIcon } from "lucide-react";
import { PageHeader } from "@/components/shell/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { JobList, type JobListItem } from "@/components/records/job-list";
import { EmptyState } from "@/components/records/empty-state";
import { requireStaff } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { BOARD_COLUMNS, JOB_STATUS_LABELS, isJobStatus } from "@/lib/jobs";
import { cn } from "@/lib/utils";
import { JobBoard } from "./board";
import { LiveRefresh } from "./live-refresh";

export const metadata: Metadata = { title: "Job cards" };

type SP = { view?: string; status?: string; q?: string };
const SELECT = "id, job_number, status, fault_description, date_in, promised_at, vehicle:vehicles(reg, make, model), customer:customers(name)";

export default function JobsPage({ searchParams }: { searchParams: Promise<SP> }) {
  return (
    <div className="animate-rise">
      <PageHeader
        eyebrow="Workshop"
        title="Job cards"
        description="Drag cards between columns, or tap the button on each card. Every screen updates live."
        actions={
          <Button asChild size="lg">
            <Link href="/jobs/new">
              <ClipboardPlusIcon /> New job card
            </Link>
          </Button>
        }
      />
      <Suspense fallback={<Skeleton className="h-[60vh] rounded-2xl" />}>
        <Jobs searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

const FILTERS = [
  { key: "active", label: "Active" },
  { key: "collected", label: "Collected" },
  { key: "cancelled", label: "Cancelled" },
  { key: "all", label: "All" },
] as const;

async function Jobs({ searchParams }: { searchParams: Promise<SP> }) {
  await requireStaff();
  const sp = await searchParams;
  const view = sp.view === "list" ? "list" : "board";
  const status = sp.status && (isJobStatus(sp.status) || ["active", "all"].includes(sp.status)) ? sp.status : "active";
  const q = (sp.q ?? "").trim().slice(0, 60);
  const supabase = await createClient();

  let query = supabase.from("jobs").select(SELECT);
  if (view === "board" || status === "active") query = query.in("status", BOARD_COLUMNS);
  else if (status !== "all") query = query.eq("status", status);
  if (view === "list" && q) {
    const safe = q.replace(/[%,()*]/g, " ");
    query = query.or(`job_number.ilike.%${safe}%,fault_description.ilike.%${safe}%`);
  }
  const { data } = await query.order(view === "board" ? "promised_at" : "date_in", { ascending: view === "board", nullsFirst: false }).limit(view === "board" ? 300 : 100);
  const jobs = (data ?? []) as unknown as JobListItem[];

  const link = (o: Partial<SP>) => {
    const p = new URLSearchParams();
    const merged = { view, status, q, ...o };
    if (merged.view === "list") p.set("view", "list");
    if (merged.view === "list" && merged.status !== "active") p.set("status", merged.status);
    if (merged.view === "list" && merged.q) p.set("q", merged.q);
    const s = p.toString();
    return s ? `/jobs?${s}` : "/jobs";
  };

  return (
    <>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <div className="inline-flex rounded-xl border bg-card p-1" role="tablist" aria-label="View">
          {(["board", "list"] as const).map((v) => {
            const Icon = v === "board" ? KanbanSquareIcon : ListIcon;
            return (
              <Link
                key={v}
                href={link({ view: v })}
                role="tab"
                aria-selected={view === v}
                className={cn("inline-flex h-10 items-center gap-2 rounded-lg px-4 text-sm font-semibold text-muted-foreground transition-colors", view === v && "bg-primary text-primary-foreground")}
              >
                <Icon className="size-4" /> {v === "board" ? "Board" : "List"}
              </Link>
            );
          })}
        </div>
        {view === "list" && (
          <>
            <div className="flex flex-wrap gap-1.5">
              {FILTERS.map((f) => (
                <Link
                  key={f.key}
                  href={link({ status: f.key })}
                  className={cn(
                    "inline-flex h-10 items-center rounded-full border px-4 text-sm font-semibold transition-colors",
                    status === f.key ? "border-primary/50 bg-primary/12 text-primary" : "text-muted-foreground hover:bg-accent",
                  )}
                >
                  {f.label}
                </Link>
              ))}
              {isJobStatus(status) && !["collected", "cancelled"].includes(status) && (
                <span className="inline-flex h-10 items-center rounded-full border border-primary/50 bg-primary/12 px-4 text-sm font-semibold text-primary">{JOB_STATUS_LABELS[status]}</span>
              )}
            </div>
            <form className="relative ml-auto w-full max-w-xs" action="/jobs">
              <input type="hidden" name="view" value="list" />
              {status !== "active" && <input type="hidden" name="status" value={status} />}
              <SearchIcon className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input name="q" defaultValue={q} placeholder="Job number or problem" className="pl-10" aria-label="Search jobs" />
            </form>
          </>
        )}
      </div>
      {view === "board" ? (
        <JobBoard jobs={jobs} />
      ) : (
        <>
          <LiveRefresh />
          {jobs.length ? (
            <JobList jobs={jobs} />
          ) : (
            <EmptyState icon={ClipboardListIcon} title={q ? `No jobs match “${q}”` : "No jobs here"} description="Use the plate search at the top to find a car by reg." />
          )}
        </>
      )}
    </>
  );
}
