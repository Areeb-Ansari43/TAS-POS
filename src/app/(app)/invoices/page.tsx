import type { Metadata } from "next";
import { FileTextIcon } from "lucide-react";
import { ComingSoon } from "@/components/shell/coming-soon";

export const metadata: Metadata = { title: "Invoices" };

export default function InvoicesPage() {
  return (
    <ComingSoon
      title="Invoices"
      phase={3}
      icon={FileTextIcon}
      description="Build, issue, print and email invoices and estimates."
      features={[
        "Reg-first builder with labour, parts and sundry lines",
        "Gap-free invoice numbers taken when an invoice is issued",
        "VAT per line when VAT-registered, rounded consistently",
        "A4 PDF with your logo, PAID stamp and payment history",
        "Email to the customer through Resend",
        "Void with a reason — invoices are never deleted",
      ]}
    />
  );
}
