import { CarFrontIcon, CheckCheckIcon, FileTextIcon, WrenchIcon, XCircleIcon } from "lucide-react";
import { JOB_STATUS_LABELS, jobCategory, type JobCategory, type JobStatus } from "@/lib/jobs";
import { daysUntil, friendlyDay } from "@/lib/records";
import { cn } from "@/lib/utils";

export const CATEGORY_STYLE: Record<JobCategory, { dot: string; chip: string; icon: React.ComponentType<{ className?: string }>; glow: string }> = {
  quote: { dot: "bg-sky-400", chip: "border-sky-400/30 bg-sky-400/10 text-sky-300", icon: FileTextIcon, glow: "shadow-[0_0_12px_rgb(56_189_248)]" },
  in_progress: { dot: "bg-primary", chip: "border-primary/35 bg-primary/12 text-primary", icon: WrenchIcon, glow: "shadow-[0_0_12px_var(--primary)]" },
  completed: { dot: "bg-success", chip: "border-success/30 bg-success/10 text-success", icon: CheckCheckIcon, glow: "shadow-[0_0_12px_var(--success)]" },
  cancelled: { dot: "bg-white/30", chip: "border-white/10 bg-white/5 text-muted-foreground", icon: XCircleIcon, glow: "" },
};

export const statusStyle = (s: JobStatus) => CATEGORY_STYLE[jobCategory(s)];

/** Status chip. In-progress jobs get a live pulsing dot. */
export function JobStatusBadge({ status, className, size = "sm" }: { status: JobStatus; className?: string; size?: "sm" | "lg" }) {
  const cat = jobCategory(status);
  const s = CATEGORY_STYLE[cat];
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
      {cat === "in_progress" ? <LiveDot /> : <Icon />}
      {JOB_STATUS_LABELS[status]}
    </span>
  );
}

export function LiveDot({ className }: { className?: string }) {
  return (
    <span className={cn("relative grid size-2.5 place-items-center", className)} aria-hidden>
      <span className="absolute inset-0 animate-ping rounded-full bg-current opacity-60" />
      <span className="relative size-2 rounded-full bg-current" />
    </span>
  );
}

/** "Keeping until Tue 9 Dec" on jobs where the car stays with us. */
export function KeepBadge({ keepUntil, status, className }: { keepUntil: string | null; status: JobStatus; className?: string }) {
  const cat = jobCategory(status);
  if (!keepUntil || cat === "completed" || cat === "cancelled") return null;
  const days = daysUntil(keepUntil) ?? 0;
  const late = days < 0;
  return (
    <span
      className={cn(
        "inline-flex h-6 items-center gap-1 rounded-full border px-2 text-xs font-semibold whitespace-nowrap",
        late ? "border-destructive/40 bg-destructive/10 text-destructive" : days === 0 ? "border-warning/40 bg-warning/10 text-warning" : "border-violet-400/30 bg-violet-400/10 text-violet-300",
        className,
      )}
    >
      <CarFrontIcon className="size-3.5" />
      {late ? `Due back ${friendlyDay(keepUntil)}` : `Keeping till ${friendlyDay(keepUntil)}`}
    </span>
  );
}
