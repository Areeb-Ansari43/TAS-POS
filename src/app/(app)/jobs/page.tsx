import type { Metadata } from "next";
import { ClipboardListIcon } from "lucide-react";
import { ComingSoon } from "@/components/shell/coming-soon";

export const metadata: Metadata = { title: "Job cards" };

export default function JobsPage() {
  return (
    <ComingSoon
      title="Job cards"
      phase={2}
      icon={ClipboardListIcon}
      description="Every car through the door, from quote to collection."
      features={[
        "Quote → approved → in progress → waiting parts → ready → collected",
        "Fault description, work carried out and mileage in",
        "Assign a mechanic and track date in / date ready",
        "Turn an approved estimate into a job card in one tap",
      ]}
    />
  );
}
