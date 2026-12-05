import { FileSpreadsheetIcon } from "lucide-react";
import { Section } from "@/components/form/field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { addDays } from "@/lib/reports";

const KINDS = [
  { kind: "payments", title: "Payments", text: "Every payment taken, with method, card details and refunds." },
  { kind: "invoices", title: "Invoices", text: "Issued and void invoices with net, VAT, total and what's owed." },
  { kind: "refunds", title: "Refunds", text: "Every refund with its reason and who gave it." },
] as const;

/** CSV downloads for the accountant. Plain GET forms, so they work as normal downloads. */
export function ExportPanel({ today }: { today: string }) {
  const monthStart = `${today.slice(0, 8)}01`;
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      {KINDS.map((k, i) => (
        <Section key={k.kind} title={k.title} description={k.text} className="animate-rise" style={{ animationDelay: `${i * 60}ms` }}>
          <form action={`/reports/export/${k.kind}`} method="get" className="grid gap-3">
            <div className="grid grid-cols-2 gap-2">
              <label className="grid gap-1 text-sm font-medium">
                From
                <Input type="date" name="from" defaultValue={monthStart} max={today} required />
              </label>
              <label className="grid gap-1 text-sm font-medium">
                To
                <Input type="date" name="to" defaultValue={today} max={addDays(today, 0)} required />
              </label>
            </div>
            <Button type="submit" variant="outline">
              <FileSpreadsheetIcon /> Download CSV
            </Button>
          </form>
        </Section>
      ))}
    </div>
  );
}
