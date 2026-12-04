import { CheckCheckIcon, CircleDotIcon, ClockIcon, FileTextIcon, PackageIcon, ThumbsUpIcon, WrenchIcon, XCircleIcon } from "lucide-react";
import { JOB_STATUS_LABELS, type JobStatus } from "@/lib/jobs";
import { isPast } from "@/lib/records";
import { cn } from "@/lib/utils";

export const JOB_STATUS_STYLE: Record<JobStatus, { dot: string; chip: string; icon: React.ComponentType<{ className?: string }> }> = {
  quote: { dot: "bg-sky-400", chip: "border-sky-400/30 bg-sky-400/10 text-sky-300", icon: FileTextIcon },
  approved: { dot: "bg-violet-400", chip: "border-violet-400/30 bg-violet-400/10 text-violet-300", icon: ThumbsUpIcon },
  in_progress: { dot: "bg-primary", chip: "border-primary/35 bg-primary/12 text-primary", icon: WrenchIcon },
  waiting_parts: { dot: "bg-warning", chip: "border-warning/30 bg-warning/10 text-warning", icon: PackageIcon },
  ready: { dot: "bg-success", chip: "border-success/30 bg-success/10 text-success", icon: CheckCheckIcon },
  collected: { dot: "bg-white/40", chip: "border-white/10 bg-white/5 text-muted-foreground", icon: CircleDotIcon },
  cancelled: { dot: "bg-destructive", chip: "border-destructive/30 bg-destructive/10 text-destructive", icon: XCircleIcon },
};

export function JobStatusBadge({ status, className, size = "sm" }: { status: JobStatus; className?: string; size?: "sm" | "lg" }) {
  const s = JOB_STATUS_STYLE[status];
  const Icon = s.icon;
  return (
    <span
      className={cn(
        "inline-flex w-fit items-center gap-1.5 rounded-full border font-semibold whitespace-nowrap",
        size === "lg" ? "h-9 px-3.5 text-sm [&>svg]:size-4" : "h-6 px-2.5 text-xs [&>svg]:size-3.5",
        s.chip,
        className,
      )}
    >
      <Icon />
      {JOB_STATUS_LABELS[status]}
    </span>
  );
}

export function PromisedBadge({ promisedAt, status }: { promisedAt: string | null; status: JobStatus }) {
  if (!promisedAt || status === "collected" || status === "cancelled") return null;
  const late = isPast(promisedAt) && status !== "ready";
  return (
    <span className={cn("inline-flex items-center gap-1 text-xs font-medium", late ? "text-destructive" : "text-muted-foreground")}>
      <ClockIcon className="size-3.5" />
      {late ? "Overdue · " : "Due "}
      {new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(promisedAt))}
    </span>
  );
}
