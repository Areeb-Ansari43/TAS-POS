import { ShieldCheckIcon, ShieldAlertIcon, ShieldXIcon, ReceiptIcon } from "lucide-react";
import { daysUntil, formatDate } from "@/lib/records";
import { cn } from "@/lib/utils";

function tone(days: number | null, bad: boolean) {
  if (bad || (days !== null && days < 0)) return "border-destructive/30 bg-destructive/10 text-destructive";
  if (days !== null && days <= 30) return "border-warning/30 bg-warning/10 text-warning";
  if (days !== null) return "border-success/30 bg-success/10 text-success";
  return "border-white/10 bg-white/5 text-muted-foreground";
}

/** MOT and road tax at a glance, from the last DVLA/DVSA lookup. */
export function VehicleStatusChips({
  motExpiry,
  motStatus,
  taxDue,
  taxStatus,
  className,
}: {
  motExpiry: string | null;
  motStatus: string | null;
  taxDue: string | null;
  taxStatus: string | null;
  className?: string;
}) {
  const motDays = daysUntil(motExpiry);
  const taxDays = daysUntil(taxDue);
  const motBad = motStatus === "Not valid";
  const taxBad = taxStatus === "Untaxed" || taxStatus === "SORN";
  if (!motExpiry && !motStatus && !taxDue && !taxStatus) return null;
  const MotIcon = motBad || (motDays !== null && motDays < 0) ? ShieldXIcon : motDays !== null && motDays <= 30 ? ShieldAlertIcon : ShieldCheckIcon;
  return (
    <div className={cn("flex flex-wrap gap-2", className)}>
      {(motExpiry || motStatus) && (
        <span className={cn("inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[13px] font-semibold", tone(motDays, motBad))}>
          <MotIcon className="size-4" />
          MOT{" "}
          {motExpiry
            ? motDays !== null && motDays < 0
              ? `expired ${formatDate(motExpiry)}`
              : `until ${formatDate(motExpiry)}`
            : motStatus}
        </span>
      )}
      {(taxDue || taxStatus) && (
        <span className={cn("inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[13px] font-semibold", tone(taxDays, taxBad))}>
          <ReceiptIcon className="size-4" />
          {taxBad ? taxStatus : `Tax ${taxDue ? `due ${formatDate(taxDue)}` : (taxStatus ?? "")}`}
        </span>
      )}
    </div>
  );
}
