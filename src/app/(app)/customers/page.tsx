import type { Metadata } from "next";
import { UsersIcon } from "lucide-react";
import { ComingSoon } from "@/components/shell/coming-soon";

export const metadata: Metadata = { title: "Customers" };

export default function CustomersPage() {
  return (
    <ComingSoon
      title="Customers"
      phase={2}
      icon={UsersIcon}
      description="Names, numbers and every vehicle they've brought in."
      features={[
        "Search by name, phone or reg",
        "Contact details and notes",
        "All vehicles, jobs and invoices for a customer",
        "Outstanding balance at a glance",
      ]}
    />
  );
}
