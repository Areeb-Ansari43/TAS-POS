/**
 * Job stages: Quote -> In progress -> Completed (or Cancelled).
 * Mirrors public.job_status_allowed(). In the database "Completed" is stored as 'collected';
 * approved / waiting_parts / ready are older stages that are no longer used.
 */

export const JOB_STATUSES = ["quote", "approved", "in_progress", "waiting_parts", "ready", "collected", "cancelled"] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

export const JOB_STATUS_LABELS: Record<JobStatus, string> = {
  quote: "Quote",
  approved: "In progress",
  in_progress: "In progress",
  waiting_parts: "In progress",
  ready: "In progress",
  collected: "Completed",
  cancelled: "Cancelled",
};

/** The categories staff filter by, in the order they're shown. */
export const JOB_CATEGORIES = [
  { key: "in_progress", label: "In progress", statuses: ["in_progress", "approved", "waiting_parts", "ready"] as JobStatus[] },
  { key: "quote", label: "Quotes & estimates", statuses: ["quote"] as JobStatus[] },
  { key: "completed", label: "Completed", statuses: ["collected"] as JobStatus[] },
  { key: "cancelled", label: "Cancelled", statuses: ["cancelled"] as JobStatus[] },
] as const;
export type JobCategory = (typeof JOB_CATEGORIES)[number]["key"];

export function jobCategory(s: JobStatus): JobCategory {
  return JOB_CATEGORIES.find((c) => c.statuses.includes(s))!.key;
}

export function isJobCategory(s: string): s is JobCategory {
  return JOB_CATEGORIES.some((c) => c.key === s);
}

const ALLOWED: Record<JobStatus, JobStatus[]> = {
  quote: ["in_progress", "cancelled"],
  in_progress: ["quote", "collected", "cancelled"],
  collected: [], // reopened only by voiding its invoice
  cancelled: ["quote"],
  approved: ["in_progress", "cancelled"],
  waiting_parts: ["in_progress", "cancelled"],
  ready: ["in_progress", "cancelled"],
};

export function canMoveJob(from: JobStatus, to: JobStatus): boolean {
  return ALLOWED[from].includes(to);
}

export function nextStatuses(from: JobStatus): JobStatus[] {
  return ALLOWED[from];
}

export function isJobStatus(s: string): s is JobStatus {
  return (JOB_STATUSES as readonly string[]).includes(s);
}
