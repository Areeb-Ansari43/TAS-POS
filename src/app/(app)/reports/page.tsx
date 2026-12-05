import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ClipboardListIcon, DownloadIcon, GitCompareArrowsIcon, HourglassIcon, ReceiptTextIcon } from "lucide-react";
import { PageHeader } from "@/components/shell/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { requireStaff } from "@/lib/auth/session";
import { londonDate } from "@/lib/records";
import { isDay } from "@/lib/reports";
import { cn } from "@/lib/utils";
import { ZReport } from "./z-report";
import { Reconcile } from "./reconcile";
import { Unpaid } from "./unpaid";
import { ExportPanel } from "./export-panel";
import { AuditLog } from "./audit-log";

export const metadata: Metadata = { title: "Reports" };

const TABS = [
  { key: "day", label: "End of day", icon: ReceiptTextIcon },
  { key: "sumup", label: "SumUp check", icon: GitCompareArrowsIcon },
  { key: "unpaid", label: "Unpaid", icon: HourglassIcon },
  { key: "export", label: "Export", icon: DownloadIcon },
  { key: "audit", label: "Audit log", icon: ClipboardListIcon, admin: true },
] as const;
type TabKey = (typeof TABS)[number]["key"];

type SP = { tab?: string; day?: string; q?: string };

export default function ReportsPage({ searchParams }: { searchParams: Promise<SP> }) {
  return (
    <div className="animate-rise">
      <PageHeader eyebrow="Tracking" title="Reports" description="Cash-up at the end of the day, check card takings against SumUp, chase unpaid invoices and export for the accountant." className="print:hidden" />
      <Suspense fallback={<Skeleton className="h-[60vh] rounded-2xl" />}>
        <Reports searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Reports({ searchParams }: { searchParams: Promise<SP> }) {
  const staff = await requireStaff();
  const sp = await searchParams;
  const isAdmin = staff.role === "admin";
  const tabs = TABS.filter((t) => !("admin" in t) || isAdmin);
  const tab: TabKey = tabs.find((t) => t.key === sp.tab)?.key ?? "day";
  const today = londonDate();
  const day = isDay(sp.day) && sp.day <= today ? sp.day : today;

  return (
    <>
      <nav aria-label="Reports" className="mb-6 flex gap-1.5 overflow-x-auto pb-1 print:hidden">
        {tabs.map((t) => (
          <Link
            key={t.key}
            href={`/reports?tab=${t.key}${t.key === "day" || t.key === "sumup" ? `&day=${day}` : ""}`}
            aria-current={tab === t.key ? "page" : undefined}
            className={cn(
              "inline-flex h-11 shrink-0 items-center gap-2 rounded-full border px-4 text-sm font-semibold transition-colors",
              tab === t.key ? "border-primary/50 bg-primary/12 text-primary" : "text-muted-foreground hover:bg-accent hover:text-foreground",
            )}
          >
            <t.icon className="size-4" /> {t.label}
          </Link>
        ))}
      </nav>
      <div key={`${tab}-${day}`} className="animate-rise">
        {tab === "day" && <ZReport day={day} today={today} />}
        {tab === "sumup" && <Reconcile day={day} today={today} />}
        {tab === "unpaid" && <Unpaid />}
        {tab === "export" && <ExportPanel today={today} />}
        {tab === "audit" && isAdmin && <AuditLog q={sp.q ?? ""} />}
      </div>
    </>
  );
}
