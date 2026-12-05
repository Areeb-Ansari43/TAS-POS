import { formatPence } from "@/lib/money";
import { cn } from "@/lib/utils";

export const INVOICE_STATUS_LABELS: Record<string, string> = {
  draft: "Draft",
  issued: "Unpaid",
  part_paid: "Part paid",
  paid: "Paid",
  void: "Void",
  refunded: "Refunded",
};

const STYLE: Record<string, string> = {
  draft: "border-white/10 bg-white/5 text-muted-foreground",
  issued: "border-warning/35 bg-warning/10 text-warning",
  part_paid: "border-warning/35 bg-warning/10 text-warning",
  paid: "border-success/30 bg-success/10 text-success",
  void: "border-white/10 bg-white/5 text-muted-foreground line-through",
  refunded: "border-white/10 bg-white/5 text-muted-foreground",
};

/** "Paid £159.00", "Unpaid £159.00", "Part paid · £100.00 left". */
export function InvoiceStatusBadge({ status, total, balance, className, size = "sm" }: { status: string; total: number; balance: number; className?: string; size?: "sm" | "lg" }) {
  const label =
    status === "paid"
      ? `Paid ${formatPence(total)}`
      : status === "issued"
        ? `Unpaid ${formatPence(balance)}`
        : status === "part_paid"
          ? `${formatPence(balance)} left`
          : status === "draft"
            ? "Draft invoice"
            : (INVOICE_STATUS_LABELS[status] ?? status);
  return (
    <span
      className={cn(
        "inline-flex w-fit items-center rounded-full border font-semibold whitespace-nowrap tabular-nums",
        size === "lg" ? "h-9 px-3.5 text-sm" : "h-6 px-2.5 text-xs",
        STYLE[status] ?? STYLE.draft,
        className,
      )}
    >
      {label}
    </span>
  );
}
