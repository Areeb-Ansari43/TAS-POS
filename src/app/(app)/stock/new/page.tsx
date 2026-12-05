import type { Metadata } from "next";
import { PageHeader } from "@/components/shell/page-header";
import { Section } from "@/components/form/field";
import { requireStaff } from "@/lib/auth/session";
import { PartForm } from "../part-form";

export const metadata: Metadata = { title: "Add part" };

export default async function NewPartPage() {
  await requireStaff();
  return (
    <div className="mx-auto max-w-3xl animate-rise">
      <PageHeader eyebrow="Stock" title="Add part" description="Only the name is needed. Add a part number so invoice lines link to it." />
      <Section title="Part details">
        <PartForm />
      </Section>
    </div>
  );
}
