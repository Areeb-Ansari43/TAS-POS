import type { Metadata } from "next";
import { CreditCardIcon } from "lucide-react";
import { ComingSoon } from "@/components/shell/coming-soon";

export const metadata: Metadata = { title: "Payments" };

export default function PaymentsPage() {
  return (
    <ComingSoon
      title="Payments"
      phase={4}
      icon={CreditCardIcon}
      description="Card on the SumUp Solo, cash with change due, bank transfer, and refunds."
      features={[
        "Send the amount straight to the Solo and wait for the tap",
        "Only marked paid when SumUp confirms it",
        "Cash with a change-due calculator",
        "Full and partial refunds with a reason (admin)",
        "Filter by date, method, status and staff; export to CSV",
        "Daily reconciliation against SumUp's records",
      ]}
    />
  );
}
