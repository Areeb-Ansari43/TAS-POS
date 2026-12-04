/** Job statuses and the moves allowed between them. Mirrors public.job_status_allowed(). */

export const JOB_STATUSES = ["quote", "approved", "in_progress", "waiting_parts", "ready", "collected", "cancelled"] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

export const JOB_STATUS_LABELS: Record<JobStatus, string> = {
  quote: "Quote",
  approved: "Approved",
  in_progress: "In progress",
  waiting_parts: "Waiting parts",
  ready: "Ready",
  collected: "Collected",
  cancelled: "Cancelled",
};

const ALLOWED: Record<JobStatus, JobStatus[]> = {
  quote: ["approved", "cancelled"],
  approved: ["quote", "in_progress", "waiting_parts", "cancelled"],
  in_progress: ["approved", "waiting_parts", "ready", "cancelled"],
  waiting_parts: ["in_progress", "cancelled"],
  ready: ["in_progress", "collected"],
  collected: [],
  cancelled: ["quote"],
};

export function canMoveJob(from: JobStatus, to: JobStatus): boolean {
  return ALLOWED[from].includes(to);
}

export function nextStatuses(from: JobStatus): JobStatus[] {
  return ALLOWED[from];
}

/** The obvious next step, shown as the big button on a job card. */
export const PRIMARY_NEXT: Partial<Record<JobStatus, { to: JobStatus; label: string; short: string }>> = {
  quote: { to: "approved", label: "Mark approved", short: "Approve" },
  approved: { to: "in_progress", label: "Start work", short: "Start work" },
  in_progress: { to: "ready", label: "Ready for collection", short: "Mark ready" },
  waiting_parts: { to: "in_progress", label: "Parts arrived", short: "Parts in" },
  ready: { to: "collected", label: "Mark collected", short: "Collected" },
};

/** Board columns, left to right. Collected and cancelled are filtered views, not columns. */
export const BOARD_COLUMNS: JobStatus[] = ["quote", "approved", "in_progress", "waiting_parts", "ready"];

export function isJobStatus(s: string): s is JobStatus {
  return (JOB_STATUSES as readonly string[]).includes(s);
}
