"use client";

import { useEffect, useOptimistic, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRightIcon, MoreHorizontalIcon, UserIcon } from "lucide-react";
import { toast } from "sonner";
import { Plate } from "@/components/brand/plate";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { JOB_STATUS_STYLE, PromisedBadge } from "@/components/records/job-status";
import { BOARD_COLUMNS, canMoveJob, JOB_STATUS_LABELS, nextStatuses, PRIMARY_NEXT, type JobStatus } from "@/lib/jobs";
import type { JobListItem } from "@/components/records/job-list";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { moveJobAction } from "./actions";

/** Re-renders the page when any job changes, so every iPad on the floor stays in step. */
export function useLiveJobs() {
  const router = useRouter();
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const supabase = createClient();
    const channel = supabase
      .channel("jobs-board")
      .on("postgres_changes", { event: "*", schema: "public", table: "jobs" }, () => {
        clearTimeout(timer);
        timer = setTimeout(() => router.refresh(), 400);
      })
      .subscribe();
    return () => {
      clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [router]);
}

export function JobBoard({ jobs }: { jobs: JobListItem[] }) {
  useLiveJobs();
  const [optimistic, move] = useOptimistic(jobs, (state, { id, to }: { id: string; to: JobStatus }) =>
    state.map((j) => (j.id === id ? { ...j, status: to } : j)),
  );
  const [, start] = useTransition();
  const [over, setOver] = useState<JobStatus | null>(null);
  const [dragging, setDragging] = useState<JobListItem | null>(null);

  const moveTo = (job: JobListItem, to: JobStatus) => {
    if (job.status === to) return;
    if (!canMoveJob(job.status, to)) {
      toast.error(`A job can't go from ${JOB_STATUS_LABELS[job.status]} to ${JOB_STATUS_LABELS[to]}.`);
      return;
    }
    if (to === "cancelled") return; // cancelling needs a reason: done on the job card
    start(async () => {
      move({ id: job.id, to });
      const r = await moveJobAction(job.id, to);
      if (r?.error) toast.error(r.error);
      else toast.success(`${job.job_number} → ${JOB_STATUS_LABELS[to]}`);
    });
  };

  return (
    <div className="-mx-4 overflow-x-auto px-4 pb-4 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
      <div className="grid grid-cols-[repeat(5,minmax(15.5rem,1fr))] gap-4">
        {BOARD_COLUMNS.map((col) => {
          const items = optimistic.filter((j) => j.status === col);
          const style = JOB_STATUS_STYLE[col];
          const canDrop = dragging ? canMoveJob(dragging.status, col) : false;
          return (
            <section
              key={col}
              aria-label={JOB_STATUS_LABELS[col]}
              onDragOver={(e) => {
                if (canDrop) {
                  e.preventDefault();
                  setOver(col);
                }
              }}
              onDragLeave={() => setOver((o) => (o === col ? null : o))}
              onDrop={(e) => {
                e.preventDefault();
                setOver(null);
                if (dragging) moveTo(dragging, col);
                setDragging(null);
              }}
              className={cn(
                "flex min-h-[60vh] min-w-0 flex-col rounded-2xl border bg-card/60 p-3 transition-colors",
                over === col && canDrop && "border-primary/60 bg-primary/5",
              )}
            >
              <header className="mb-3 flex items-center gap-2 px-1.5 pt-1">
                <span className={cn("size-2.5 rounded-full", style.dot)} />
                <h2 className="font-semibold">{JOB_STATUS_LABELS[col]}</h2>
                <span className="ml-auto rounded-full bg-white/8 px-2 text-sm font-semibold tabular-nums text-muted-foreground">{items.length}</span>
              </header>
              <ul className="grid content-start gap-2.5">
                {items.map((j) => (
                  <BoardCard key={j.id} job={j} onMove={moveTo} onDragStart={() => setDragging(j)} onDragEnd={() => {
                    setDragging(null);
                    setOver(null);
                  }} />
                ))}
                {!items.length && <li className="rounded-xl border border-dashed border-white/10 px-3 py-8 text-center text-sm text-muted-foreground">Nothing here</li>}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}

function BoardCard({
  job,
  onMove,
  onDragStart,
  onDragEnd,
}: {
  job: JobListItem;
  onMove: (j: JobListItem, to: JobStatus) => void;
  onDragStart: () => void;
  onDragEnd: () => void;
}) {
  const primary = PRIMARY_NEXT[job.status];
  const others = nextStatuses(job.status).filter((s) => s !== "cancelled" && s !== primary?.to);
  return (
    <li
      draggable
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", job.id);
        onDragStart();
      }}
      onDragEnd={onDragEnd}
      className="group min-w-0 rounded-xl border bg-card p-3 shadow-sm transition-colors hover:border-white/15"
    >
      <Link href={`/jobs/${job.id}`} className="block rounded-lg focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none">
        <div className="flex items-center justify-between gap-2">
          {job.vehicle ? <Plate reg={job.vehicle.reg} size="sm" /> : <span />}
          <span className="truncate font-mono text-xs text-muted-foreground">{job.job_number}</span>
        </div>
        <p className="mt-2 truncate font-semibold">{[job.vehicle?.make, job.vehicle?.model].filter(Boolean).join(" ") || "Vehicle"}</p>
        {job.customer && (
          <p className="flex items-center gap-1 truncate text-sm text-muted-foreground">
            <UserIcon className="size-3.5" /> {job.customer.name}
          </p>
        )}
        {job.fault_description && <p className="mt-1.5 line-clamp-2 text-sm text-muted-foreground">{job.fault_description}</p>}
        <div className="mt-1.5">
          <PromisedBadge promisedAt={job.promised_at} status={job.status} />
        </div>
      </Link>
      <div className="mt-3 flex gap-1.5">
        {primary && (
          <Button size="sm" variant="secondary" className="h-10 min-w-0 flex-1" onClick={() => onMove(job, primary.to)}>
            <span className="truncate">{primary.short}</span> <ArrowRightIcon />
          </Button>
        )}
        {others.length > 0 && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="icon" variant="ghost" className="size-10" aria-label={`Move ${job.job_number}`}>
                <MoreHorizontalIcon />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuLabel>Move to…</DropdownMenuLabel>
              {others.map((s) => (
                <DropdownMenuItem key={s} onSelect={() => onMove(job, s)} className="min-h-11">
                  <span className={cn("size-2 rounded-full", JOB_STATUS_STYLE[s].dot)} /> {JOB_STATUS_LABELS[s]}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
    </li>
  );
}
