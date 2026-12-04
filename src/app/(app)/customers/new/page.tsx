import type { Metadata } from "next";
import { PageHeader } from "@/components/shell/page-header";
import { Section } from "@/components/form/field";
import { CustomerForm } from "../customer-form";

export const metadata: Metadata = { title: "New customer" };

export default function NewCustomerPage() {
  return (
    <div className="mx-auto max-w-3xl animate-rise">
      <PageHeader eyebrow="Customers" title="New customer" description="Only the name is required. Add a phone or email so you can reach them." />
      <Section title="Customer details">
        <CustomerForm />
      </Section>
    </div>
  );
}
