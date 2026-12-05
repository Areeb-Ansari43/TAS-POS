import Link from "next/link";
import { Suspense } from "react";
import {
  ArrowRightIcon,
  CheckCircle2Icon,
  CircleDashedIcon,
  ClipboardPlusIcon,
  WrenchIcon,
  FilePlus2Icon,
  ShieldAlertIcon,
  SearchIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { requireStaff } from "@/lib/auth/session";
import { getSettings } from "@/lib/settings";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import { jobCategory, type JobStatus } from "@/lib/jobs";
import { CATEGORY_STYLE } from "@/components/records/job-status";
import { CountUp } from "@/components/motion/count-up";
import { londonDate } from "@/lib/records";

export default function DashboardPage({ searchParams }: { searchParams: Promise<{ denied?: string }> }) {
  return (
    <div className="grid gap-8">
      <Suspense fallback={<Skeleton className="h-24 w-full max-w-xl" />}>
        <Greeting searchParams={searchParams} />
      </Suspense>

      <section aria-labelledby="quick-actions" className="animate-rise [animation-delay:60ms]">
        <h2 id="quick-actions" className="sr-only">
          Quick actions
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <QuickAction href="/jobs/new" icon={ClipboardPlusIcon} label="New job card" hint="Reg first" primary />
          <QuickAction href="/jobs?show=in_progress" icon={WrenchIcon} label="In the workshop" hint="Live" />
          <QuickAction href="/vehicles" icon={SearchIcon} label="Find a vehicle" hint="Press /" />
          <QuickAction href="/invoices" icon={FilePlus2Icon} label="Invoices" hint="Print · QR" />
        </div>
      </section>

      <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        <div className="grid content-start gap-6">
          <Suspense fallback={<Skeleton className="h-32 rounded-2xl" />}>
            <WorkshopToday />
          </Suspense>
          <Suspense fallback={<Skeleton className="h-96 rounded-2xl" />}>
            <SetupChecklist />
          </Suspense>
        </div>
        <Roadmap />
      </div>
    </div>
  );
}

async function Greeting({ searchParams }: { searchParams: Promise<{ denied?: string }> }) {
  const [staff, { denied }] = await Promise.all([requireStaff(), searchParams]);
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: "Europe/London" }).format(new Date()),
  );
  const greet = hour < 12 ? "Morning" : hour < 18 ? "Afternoon" : "Evening";
  return (
    <div className="animate-rise">
      {denied === "admin" && (
        <Alert variant="warning" className="mb-6 max-w-2xl">
          <ShieldAlertIcon />
          <AlertTitle>That page is for admins only</AlertTitle>
          <AlertDescription>Ask the owner if you need something changed in Settings.</AlertDescription>
        </Alert>
      )}
      <p className="mb-1 text-xs font-bold tracking-[0.18em] text-primary uppercase">Dashboard</p>
      <h1 className="font-display text-4xl font-extrabold uppercase italic sm:text-5xl">
        {greet}, {staff.name.split(" ")[0]}
      </h1>
      <p className="mt-2 text-[15px] text-muted-foreground">
        Takings and unpaid invoices will show here from phase 5.
      </p>
    </div>
  );
}

function QuickAction({
  href,
  icon: Icon,
  label,
  hint,
  primary,
}: {
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  hint: string;
  primary?: boolean;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "group relative flex h-28 flex-col justify-between overflow-hidden rounded-2xl border p-5 transition-[transform,background-color,border-color] duration-200 ease-[var(--ease-out)] outline-none hover:-translate-y-0.5 focus-visible:ring-[3px] focus-visible:ring-ring/50 active:scale-[0.98]",
        primary
          ? "border-primary/50 bg-gradient-to-br from-primary to-[#c94f00] text-primary-foreground shadow-[0_14px_40px_-16px_var(--primary)]"
          : "bg-card hairline-top hover:border-white/15 hover:bg-accent",
      )}
    >
      <div className="flex items-start justify-between">
        <Icon className={cn("size-7", primary ? "text-primary-foreground" : "text-primary")} />
        <span
          className={cn(
            "rounded-full px-2 py-0.5 text-[11px] font-bold tracking-wide uppercase",
            primary ? "bg-black/15 text-primary-foreground/80" : "bg-white/5 text-muted-foreground",
          )}
        >
          {hint}
        </span>
      </div>
      <div className="flex items-center justify-between">
        <span className="font-display text-2xl font-bold uppercase italic">{label}</span>
        <ArrowRightIcon className="size-5 opacity-60 transition-transform duration-200 group-hover:translate-x-1 group-hover:opacity-100" />
      </div>
    </Link>
  );
}

async function SetupChecklist() {
  const staff = await requireStaff();
  const settings = await getSettings();
  const supabase = await createClient();
  const { count: staffCount } = await supabase.from("staff_profiles").select("id", { count: "exact", head: true });

  const items = [
    {
      label: "Business name, address and contact details",
      done: !!(settings.business_name && settings.address_line1 && settings.postcode && (settings.phone || settings.email)),
      href: "/settings?tab=business",
    },
    { label: "Logo uploaded for invoices", done: !!settings.logo_path, href: "/settings?tab=branding" },
    {
      label: settings.vat_registered ? "VAT number entered" : "VAT set to not registered",
      done: !settings.vat_registered || !!settings.vat_number,
      href: "/settings?tab=invoicing",
    },
    { label: "Labour rate set", done: settings.labour_rate_pence > 0, href: "/settings?tab=invoicing" },
    {
      label: "Bank details for transfers (optional)",
      done: !!(settings.bank_sort_code && settings.bank_account_number),
      href: "/settings?tab=payments",
      optional: true,
    },
    {
      label: "SumUp Solo paired",
      done: settings.sumup_reader_status !== "unpaired",
      href: "/settings?tab=reader",
      later: "Phase 4",
    },
    { label: "Staff accounts added", done: (staffCount ?? 0) > 1, href: "/settings?tab=staff" },
  ];
  const required = items.filter((i) => !i.optional && !i.later);
  const doneCount = required.filter((i) => i.done).length;
  const pct = Math.round((doneCount / required.length) * 100);
  const isAdmin = staff.role === "admin";

  return (
    <section className="rounded-2xl border bg-card p-6 hairline-top animate-rise [animation-delay:120ms] sm:p-8">
      <div className="mb-6 flex items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold">Get the till ready</h2>
          <p className="text-sm text-muted-foreground">
            {isAdmin ? "Everything here appears on your invoices." : "The owner sets these up in Settings."}
          </p>
        </div>
        <div className="text-right">
          <p className="font-display text-4xl font-extrabold italic tabular text-primary">{pct}%</p>
          <p className="text-xs text-muted-foreground tabular">
            {doneCount} of {required.length} done
          </p>
        </div>
      </div>
      <div className="mb-6 h-1.5 overflow-hidden rounded-full bg-white/8" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Setup progress">
        <div className="h-full rounded-full bg-primary shadow-[0_0_14px_var(--primary)] transition-[width] duration-700" style={{ width: `${pct}%` }} />
      </div>
      <ul className="grid gap-1">
        {items.map((item) => {
          const row = (
            <>
              {item.done ? (
                <CheckCircle2Icon className="size-5 shrink-0 text-success" />
              ) : (
                <CircleDashedIcon className="size-5 shrink-0 text-muted-foreground" />
              )}
              <span className={cn("flex-1 text-[15px]", item.done && "text-muted-foreground line-through decoration-white/20")}>
                {item.label}
              </span>
              {item.later && !item.done && <Badge variant="secondary">{item.later}</Badge>}
              {item.optional && !item.done && <Badge variant="secondary">Optional</Badge>}
              {isAdmin && !item.done && <ArrowRightIcon className="size-4 text-muted-foreground" />}
            </>
          );
          return (
            <li key={item.label}>
              {isAdmin && !item.done ? (
                <Link
                  href={item.href}
                  className="flex min-h-12 items-center gap-3 rounded-xl px-3 transition-colors hover:bg-white/[0.04] focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
                >
                  {row}
                </Link>
              ) : (
                <div className="flex min-h-12 items-center gap-3 px-3">{row}</div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

async function WorkshopToday() {
  await requireStaff();
  const supabase = await createClient();
  const today = londonDate();
  const [{ data: jobs }, { data: unpaid }] = await Promise.all([
    supabase.from("jobs").select("status, keep_until, collected_at").in("status", ["quote", "in_progress", "approved", "waiting_parts", "ready", "collected"]),
    supabase.from("invoices").select("balance_due_pence").eq("kind", "invoice").in("status", ["issued", "part_paid"]),
  ]);
  const rows = jobs ?? [];
  const inProgress = rows.filter((j) => jobCategory(j.status as JobStatus) === "in_progress");
  const tiles = [
    { label: "In progress", n: inProgress.length, href: "/jobs?show=in_progress", dot: CATEGORY_STYLE.in_progress.dot },
    { label: "Keeping overnight", n: inProgress.filter((j) => j.keep_until).length, href: "/jobs?show=in_progress", dot: "bg-violet-400" },
    { label: "Quotes", n: rows.filter((j) => j.status === "quote").length, href: "/jobs?show=quote", dot: CATEGORY_STYLE.quote.dot },
    { label: "Done today", n: rows.filter((j) => j.status === "collected" && j.collected_at && londonDate(j.collected_at) === today).length, href: "/jobs?show=completed", dot: CATEGORY_STYLE.completed.dot },
  ];
  const owed = (unpaid ?? []).reduce((a, i) => a + i.balance_due_pence, 0);
  return (
    <section className="rounded-2xl border bg-card p-6 hairline-top animate-rise [animation-delay:90ms] sm:p-8">
      <div className="mb-5 flex items-center justify-between">
        <h2 className="text-lg font-semibold">In the workshop</h2>
        <Link href="/jobs" className="text-sm font-semibold text-primary hover:underline">
          All job cards
        </Link>
      </div>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {tiles.map((t, i) => (
          <li key={t.label} className="animate-rise" style={{ animationDelay: `${120 + i * 50}ms` }}>
            <Link href={t.href} className="grid gap-1 rounded-xl border bg-black/20 p-3.5 transition-[transform,background-color,border-color] duration-200 hover:-translate-y-0.5 hover:border-white/15 hover:bg-accent">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                <span className={cn("size-2 rounded-full", t.dot)} /> {t.label}
              </span>
              <CountUp value={t.n} className="font-display text-4xl font-extrabold" />
            </Link>
          </li>
        ))}
      </ul>
      <Link href="/invoices?show=unpaid" className="mt-3 flex items-center justify-between rounded-xl border bg-black/20 p-3.5 transition-colors hover:border-white/15 hover:bg-accent">
        <span className="flex items-center gap-2 text-sm font-semibold text-muted-foreground">
          <span className="size-2 rounded-full bg-warning" /> Waiting for payment · {(unpaid ?? []).length} {(unpaid ?? []).length === 1 ? "invoice" : "invoices"}
        </span>
        <CountUp value={owed} money className="font-display text-2xl font-extrabold text-warning" />
      </Link>
    </section>
  );
}

function Roadmap() {
  const phases = [
    { n: 1, name: "Foundation", detail: "Secure sign-in, settings, staff", done: true },
    { n: 2, name: "Customers & job cards", detail: "Reg search, vehicle history, estimates", done: true },
    { n: 3, name: "Invoices", detail: "From job cards, PDF, print, QR download", done: true },
    { n: 4, name: "Payments", detail: "SumUp Solo, cash, transfer, refunds", done: true },
    { n: 5, name: "Tracking & reports", detail: "Dashboard, Z-report, reconciliation" },
    { n: 6, name: "Polish", detail: "Offline banner, shortcuts, seed data" },
  ];
  return (
    <section className="rounded-2xl border bg-card p-6 hairline-top animate-rise [animation-delay:180ms] sm:p-8">
      <h2 className="mb-6 text-lg font-semibold">Build progress</h2>
      <ol className="relative grid gap-5 before:absolute before:top-2 before:bottom-2 before:left-[15px] before:w-px before:bg-white/10">
        {phases.map((p) => (
          <li key={p.n} className="relative flex gap-4">
            <span
              className={cn(
                "relative z-10 grid size-8 shrink-0 place-items-center rounded-full border font-display text-sm font-bold tabular",
                p.done ? "border-primary bg-primary text-primary-foreground shadow-[0_0_14px_var(--primary)]" : "border-white/15 bg-card text-muted-foreground",
              )}
            >
              {p.n}
            </span>
            <div>
              <p className={cn("font-semibold", !p.done && "text-foreground/80")}>{p.name}</p>
              <p className="text-sm text-muted-foreground">{p.detail}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
