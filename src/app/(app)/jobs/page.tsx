import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ClipboardListIcon, ClipboardPlusIcon, SearchIcon } from "lucide-react";
import { PageHeader } from "@/components/shell/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { JOB_LIST_SELECT, JobList, type JobListItem } from "@/components/records/job-list";
import { CATEGORY_STYLE } from "@/components/records/job-status";
import { EmptyState } from "@/components/records/empty-state";
import { requireStaff } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { isJobCategory, JOB_CATEGORIES, jobCategory, type JobCategory, type JobStatus } from "@/lib/jobs";
import { cn } from "@/lib/utils";
import { CategoryMenu, Count } from "./category-menu";
import { LoadError } from "@/components/records/load-error";
import { LiveRefresh } from "./live-refresh";

export const metadata: Metadata = { title: "Job cards" };

type SP = { show?: string; q?: string };

export default function JobsPage({ searchParams }: { searchParams: Promise<SP> }) {
  return (
    <div className="animate-rise">
      <PageHeader
        eyebrow="Workshop log"
        title="Job cards"
        description="Every car we've worked on. Pick a category, or search by job number, reg or problem."
        actions={
          <Button asChild size="lg" className="btn-shine">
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

const COMPLETED_IN_ALL = 15;

async function Jobs({ searchParams }: { searchParams: Promise<SP> }) {
  await requireStaff();
  const sp = await searchParams;
  const show: JobCategory | "all" = sp.show && isJobCategory(sp.show) ? sp.show : "all";
  const q = (sp.q ?? "").trim().slice(0, 60);
  const supabase = await createClient();

  // Counts for the dropdown.
  const { data: all } = await supabase.from("jobs").select("status");
  const counts = Object.fromEntries(JOB_CATEGORIES.map((c) => [c.key, 0])) as Record<JobCategory, number>;
  for (const r of all ?? []) counts[jobCategory(r.status as JobStatus)] += 1;

  let jobs: JobListItem[] = [];
  let loadError: unknown = null;
  if (q) {
    const safe = q.replace(/[%,()*]/g, " ");
    const reg = safe.toUpperCase().replace(/[^A-Z0-9]/g, "");
    let vehicleIds: string[] = [];
    if (reg.length >= 2) {
      const { data: vs } = await supabase.from("vehicles").select("id").like("reg", `%${reg}%`).limit(50);
      vehicleIds = (vs ?? []).map((v) => v.id);
    }
    let query = supabase
      .from("jobs")
      .select(JOB_LIST_SELECT)
      .or([`job_number.ilike.%${safe}%`, `fault_description.ilike.%${safe}%`, ...(vehicleIds.length ? [`vehicle_id.in.(${vehicleIds.join(",")})`] : [])].join(","));
    if (show !== "all") query = query.in("status", JOB_CATEGORIES.find((c) => c.key === show)!.statuses);
    const { data, error } = await query.order("date_in", { ascending: false }).limit(100);
    loadError = error;
    jobs = (data ?? []) as unknown as JobListItem[];
  } else {
    const cats = show === "all" ? JOB_CATEGORIES.filter((c) => c.key !== "cancelled") : JOB_CATEGORIES.filter((c) => c.key === show);
    const results = await Promise.all(
      cats.map((c) => {
        let query = supabase.from("jobs").select(JOB_LIST_SELECT).in("status", c.statuses);
        query =
          c.key === "in_progress"
            ? query.order("keep_until", { ascending: true, nullsFirst: false }).order("date_in", { ascending: false })
            : c.key === "completed"
              ? query.order("collected_at", { ascending: false, nullsFirst: false })
              : query.order("date_in", { ascending: false });
        return query.limit(show === "all" && c.key === "completed" ? COMPLETED_IN_ALL : 200);
      }),
    );
    loadError = results.find((r) => r.error)?.error ?? null;
    jobs = results.flatMap((r) => (r.data ?? []) as unknown as JobListItem[]);
  }
  if (loadError) console.error("jobs list failed", loadError);

  const groups = show === "all" && !q ? JOB_CATEGORIES.filter((c) => c.key !== "cancelled") : null;

  return (
    <>
      <LiveRefresh />
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <CategoryMenu current={show} counts={counts} q={q} />
        <div className="hidden flex-wrap gap-1.5 md:flex">
          {JOB_CATEGORIES.filter((c) => c.key !== "cancelled").map((c) => (
            <Link
              key={c.key}
              href={show === c.key ? "/jobs" : `/jobs?show=${c.key}`}
              className={cn(
                "inline-flex h-10 items-center gap-2 rounded-full border px-3.5 text-sm font-semibold transition-colors",
                show === c.key ? "border-primary/50 bg-primary/12 text-primary" : "text-muted-foreground hover:bg-accent hover:text-foreground",
              )}
            >
              <span className={cn("size-2 rounded-full", CATEGORY_STYLE[c.key].dot)} /> {c.label} <Count n={counts[c.key]} active={show === c.key} />
            </Link>
          ))}
        </div>
        <form className="relative ml-auto w-full max-w-xs" action="/jobs">
          {show !== "all" && <input type="hidden" name="show" value={show} />}
          <SearchIcon className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input name="q" defaultValue={q} placeholder="Job number, reg or problem" className="h-11 pl-10" aria-label="Search jobs" />
        </form>
      </div>

      {loadError ? (
        <LoadError what="the job cards" />
      ) : !jobs.length ? (
        <EmptyState
          icon={ClipboardListIcon}
          title={q ? `No jobs match “${q}”` : show === "all" ? "No jobs yet" : `Nothing in ${JOB_CATEGORIES.find((c) => c.key === show)!.label.toLowerCase()}`}
          description="Start a job card when a car comes in. It becomes the record of what we did."
        />
      ) : groups ? (
        <div className="grid gap-8">
          {groups.map((g) => {
            const items = jobs.filter((j) => jobCategory(j.status) === g.key);
            if (!items.length) return null;
            return (
              <section key={g.key} aria-labelledby={`grp-${g.key}`}>
                <h2 id={`grp-${g.key}`} className="mb-3 flex items-center gap-2.5 text-sm font-bold tracking-[0.14em] text-muted-foreground uppercase">
                  <span className={cn("size-2.5 rounded-full", CATEGORY_STYLE[g.key].dot, CATEGORY_STYLE[g.key].glow)} />
                  {g.label}
                  <Count n={counts[g.key]} />
                  {g.key === "completed" && counts.completed > COMPLETED_IN_ALL && (
                    <Link href="/jobs?show=completed" className="ml-auto text-xs font-semibold tracking-normal text-primary normal-case hover:underline">
                      See all {counts.completed}
                    </Link>
                  )}
                </h2>
                <JobList jobs={items} />
              </section>
            );
          })}
        </div>
      ) : (
        <JobList jobs={jobs} />
      )}
    </>
  );
}
