import type { Metadata } from "next";
import { BarChart3Icon } from "lucide-react";
import { ComingSoon } from "@/components/shell/coming-soon";

export const metadata: Metadata = { title: "Reports" };

export default function ReportsPage() {
  return (
    <ComingSoon
      title="Reports"
      phase={5}
      icon={BarChart3Icon}
      description="Takings, cash-up and reconciliation."
      features={[
        "End-of-day Z-report with expected vs counted cash",
        "Takings by payment method",
        "Outstanding invoices with days overdue",
        "SumUp reconciliation flags",
        "Audit log viewer (admin)",
      ]}
    />
  );
}
