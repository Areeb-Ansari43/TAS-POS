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
  ClipboardCheckIcon,
  PlusCircleIcon,
  ArrowRightLeftIcon,
  MessageSquareIcon,
  BanknoteIcon,
  Undo2Icon,
  ReceiptIcon,
  FileTextIcon,
  XCircleIcon,
  BoxesIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { requireStaff } from "@/lib/auth/session";
import { getSettings } from "@/lib/settings";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import { jobCategory, JOB_STATUS_LABELS, type JobStatus } from "@/lib/jobs";
import { CATEGORY_STYLE } from "@/components/records/job-status";
import { CountUp } from "@/components/motion/count-up";
import { londonDate, stockLevel } from "@/lib/records";
import { formatReg } from "@/lib/reg";
import { formatPence } from "@/lib/money";
import { addDays, londonDayBounds, METHOD_OF } from "@/lib/reports";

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

      <Suspense fallback={<Skeleton className="h-56 rounded-3xl" />}>
        <Takings />
      </Suspense>

      <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        <div className="grid content-start gap-6">
          <Suspense fallback={<Skeleton className="h-32 rounded-2xl" />}>
            <WorkshopToday />
          </Suspense>
          <Suspense fallback={<Skeleton className="h-96 rounded-2xl" />}>
            <SetupChecklist />
          </Suspense>
        </div>
        <Suspense fallback={<Skeleton className="h-80 rounded-2xl" />}>
          <RecentActivity />
        </Suspense>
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
      <p className="mt-2 text-[15px] text-muted-foreground">Here&apos;s how today is going.</p>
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
          : "bg-card hairline-top hover:border-ink/15 hover:bg-accent",
      )}
    >
      <div className="flex items-start justify-between">
        <Icon className={cn("size-7", primary ? "text-primary-foreground" : "text-primary")} />
        <span
          className={cn(
            "rounded-full px-2 py-0.5 text-[11px] font-bold tracking-wide uppercase",
            primary ? "bg-shade/15 text-primary-foreground/80" : "bg-ink/5 text-muted-foreground",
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

  const items: { label: string; done: boolean; href: string; optional?: boolean }[] = [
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
      label: "Bank details for invoices",
      done: !!(settings.bank_sort_code && settings.bank_account_number),
      href: "/settings?tab=payments",
    },
    { label: "Terms & conditions on invoices", done: !!settings.terms_and_conditions?.trim(), href: "/settings?tab=branding" },
    {
      label: "SumUp Solo paired",
      done: settings.sumup_reader_status !== "unpaired",
      href: "/settings?tab=reader",
    },
    { label: "Staff accounts added", done: (staffCount ?? 0) > 1, href: "/settings?tab=staff" },
  ];
  const required = items.filter((i) => !i.optional);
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
      <div className="mb-6 h-1.5 overflow-hidden rounded-full bg-ink/8" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Setup progress">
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
              {item.optional && !item.done && <Badge variant="secondary">Optional</Badge>}
              {isAdmin && !item.done && <ArrowRightIcon className="size-4 text-muted-foreground" />}
            </>
          );
          return (
            <li key={item.label}>
              {isAdmin && !item.done ? (
                <Link
                  href={item.href}
                  className="flex min-h-12 items-center gap-3 rounded-xl px-3 transition-colors hover:bg-ink/[0.04] focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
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
  const [{ data: jobs }, { data: unpaid }, { data: parts }] = await Promise.all([
    supabase.from("jobs").select("status, keep_until, collected_at").in("status", ["quote", "in_progress", "approved", "waiting_parts", "ready", "collected"]),
    supabase.from("invoices").select("balance_due_pence").eq("kind", "invoice").in("status", ["issued", "part_paid"]),
    supabase.from("parts").select("qty_in_stock, low_stock_at").eq("active", true),
  ]);
  const lowStock = (parts ?? []).filter((p) => stockLevel(p) !== "ok").length;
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
            <Link href={t.href} className="grid gap-1 rounded-xl border bg-shade/20 p-3.5 transition-[transform,background-color,border-color] duration-200 hover:-translate-y-0.5 hover:border-ink/15 hover:bg-accent">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                <span className={cn("size-2 rounded-full", t.dot)} /> {t.label}
              </span>
              <CountUp value={t.n} className="font-display text-4xl font-extrabold" />
            </Link>
          </li>
        ))}
      </ul>
      <Link href="/invoices?show=unpaid" className="mt-3 flex items-center justify-between rounded-xl border bg-shade/20 p-3.5 transition-colors hover:border-ink/15 hover:bg-accent">
        <span className="flex items-center gap-2 text-sm font-semibold text-muted-foreground">
          <span className="size-2 rounded-full bg-warning" /> Waiting for payment · {(unpaid ?? []).length} {(unpaid ?? []).length === 1 ? "invoice" : "invoices"}
        </span>
        <CountUp value={owed} money className="font-display text-2xl font-extrabold text-warning" />
      </Link>
      {lowStock > 0 && (
        <Link href="/stock?show=low" className="mt-3 flex animate-pop items-center justify-between rounded-xl border border-destructive/30 bg-destructive/8 p-3.5 transition-colors hover:bg-destructive/12">
          <span className="flex items-center gap-2 text-sm font-semibold text-destructive">
            <BoxesIcon className="size-4" /> Low on stock · {lowStock} {lowStock === 1 ? "part" : "parts"} to reorder
          </span>
          <ArrowRightIcon className="size-4 text-destructive" />
        </Link>
      )}
    </section>
  );
}

/** Today's money, split by method, with the last seven days as bars. */
async function Takings() {
  await requireStaff();
  const supabase = await createClient();
  const today = londonDate();
  const weekStart = addDays(today, -6);
  const { start } = londonDayBounds(weekStart);
  const [{ data: pays }, { data: refs }] = await Promise.all([
    supabase.from("payments").select("amount_pence, method, paid_at").in("status", ["successful", "part_refunded", "refunded"]).gte("paid_at", start),
    supabase.from("refunds").select("amount_pence, method, completed_at").eq("status", "successful").gte("completed_at", start),
  ]);
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const net = new Map(days.map((d) => [d, 0]));
  const todayBy = { card: 0, cash: 0, bank_transfer: 0 };
  for (const p of pays ?? []) {
    const d = londonDate(p.paid_at as string);
    net.set(d, (net.get(d) ?? 0) + p.amount_pence);
    if (d === today) todayBy[METHOD_OF[p.method as keyof typeof METHOD_OF]] += p.amount_pence;
  }
  for (const r of refs ?? []) {
    const d = londonDate(r.completed_at as string);
    net.set(d, (net.get(d) ?? 0) - r.amount_pence);
    if (d === today) todayBy[METHOD_OF[(r.method ?? "cash") as keyof typeof METHOD_OF]] -= r.amount_pence;
  }
  const todayNet = net.get(today) ?? 0;
  const yesterday = net.get(addDays(today, -1)) ?? 0;
  const week = [...net.values()].reduce((a, b) => a + b, 0);
  const max = Math.max(1, ...net.values());
  const split = [
    { label: "Card", v: todayBy.card, dot: "bg-primary" },
    { label: "Cash", v: todayBy.cash, dot: "bg-emerald-400" },
    { label: "Transfer", v: todayBy.bank_transfer, dot: "bg-sky-400" },
  ];
  return (
    <section className="animate-rise relative overflow-hidden rounded-3xl border border-primary/25 bg-gradient-to-br from-primary/15 via-card to-card p-6 [animation-delay:80ms] sm:p-8">
      <span aria-hidden className="pointer-events-none absolute -top-28 -left-20 size-80 rounded-full bg-primary/15 blur-3xl" />
      <div className="relative grid gap-8 lg:grid-cols-[1fr_1.2fr] lg:items-end">
        <div>
          <p className="text-xs font-bold tracking-[0.18em] text-primary uppercase">Taken today</p>
          <CountUp value={todayNet} money className="mt-1 block font-display text-6xl font-extrabold italic" />
          <p className="mt-1 text-sm text-muted-foreground">
            {yesterday > 0 || todayNet > 0 ? `Yesterday ${formatPence(yesterday)} · ` : ""}Last 7 days {formatPence(week)}
          </p>
          <ul className="mt-5 flex flex-wrap gap-2">
            {split.map((x) => (
              <li key={x.label} className="flex items-center gap-2 rounded-full border bg-shade/25 px-3 py-1.5 text-sm">
                <span className={cn("size-2 rounded-full", x.dot)} /> {x.label} <span className="font-semibold tabular-nums">{formatPence(x.v)}</span>
              </li>
            ))}
          </ul>
          <Link href="/reports" className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline">
            End-of-day report <ArrowRightIcon className="size-4" />
          </Link>
        </div>
        <ol aria-label="Takings for the last 7 days" className="flex h-44 items-end gap-2 sm:gap-3">
          {days.map((d, i) => {
            const v = net.get(d) ?? 0;
            const pct = Math.max(3, (Math.max(v, 0) / max) * 100);
            const isToday = d === today;
            return (
              <li key={d} className="group grid h-full flex-1 grid-rows-[1fr_auto] gap-2 text-center">
                <div className="relative flex items-end">
                  <span className="pointer-events-none absolute -top-1 left-1/2 -translate-x-1/2 -translate-y-full rounded-md bg-popover px-1.5 py-0.5 text-[11px] font-semibold whitespace-nowrap tabular-nums opacity-0 shadow transition-opacity group-hover:opacity-100">
                    {formatPence(v)}
                  </span>
                  <div
                    className={cn("animate-grow-up w-full origin-bottom rounded-t-lg", isToday ? "bg-primary shadow-[0_0_24px_-4px_var(--primary)]" : "bg-ink/12 group-hover:bg-ink/20")}
                    style={{ height: `${pct}%`, animationDelay: `${120 + i * 60}ms` }}
                  />
                </div>
                <span className={cn("text-[11px] font-semibold", isToday ? "text-primary" : "text-muted-foreground")}>
                  {isToday ? "Today" : new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`))}
                </span>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}

/** Cars whose MOT runs out in the next 30 days (or has just run out): worth a call. */
type FeedEvent = {
  id: number;
  kind: string;
  from_status: JobStatus | null;
  to_status: JobStatus | null;
  note: string | null;
  created_by: string | null;
  created_at: string;
  job: { id: string; job_number: string | null; vehicle: { reg: string } | null } | null;
};

const FEED_STYLE: Record<string, { icon: React.ComponentType<{ className?: string }>; tone: string }> = {
  created: { icon: PlusCircleIcon, tone: "bg-sky-500/15 text-sky-500" },
  status: { icon: ArrowRightLeftIcon, tone: "bg-primary/15 text-primary" },
  note: { icon: MessageSquareIcon, tone: "bg-ink/8 text-muted-foreground" },
  payment: { icon: BanknoteIcon, tone: "bg-success/15 text-success" },
  refund: { icon: Undo2Icon, tone: "bg-destructive/15 text-destructive" },
  invoice_issued: { icon: ReceiptIcon, tone: "bg-violet-500/15 text-violet-500" },
  invoice_void: { icon: ReceiptIcon, tone: "bg-destructive/15 text-destructive" },
  mot: { icon: ClipboardCheckIcon, tone: "bg-emerald-500/15 text-emerald-500" },
  estimate_issued: { icon: FileTextIcon, tone: "bg-sky-500/15 text-sky-500" },
  estimate_approved: { icon: CheckCircle2Icon, tone: "bg-success/15 text-success" },
  estimate_declined: { icon: XCircleIcon, tone: "bg-destructive/15 text-destructive" },
};

function feedText(e: FeedEvent) {
  if (e.kind === "status" && e.from_status && e.to_status) return `${JOB_STATUS_LABELS[e.from_status]} → ${JOB_STATUS_LABELS[e.to_status]}`;
  if (e.kind === "created") return `New job card${e.to_status ? ` (${JOB_STATUS_LABELS[e.to_status].toLowerCase()})` : ""}`;
  if (e.kind === "invoice_issued" && e.note && !/\s/.test(e.note)) return `Invoice ${e.note} issued`;
  return e.note ?? e.kind.replace(/_/g, " ");
}

function when(iso: string, today: string) {
  const d = new Date(iso);
  const mins = Math.round((Date.now() - d.getTime()) / 60_000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const t = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit" }).format(d);
  if (londonDate(d) === today) return t;
  return `${new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", day: "numeric", month: "short" }).format(d)}, ${t}`;
}

/** What's been happening: jobs, invoices, payments, MOTs, notes — newest first. */
async function RecentActivity() {
  await requireStaff();
  const supabase = await createClient();
  const today = londonDate();
  const [{ data }, { data: staff }] = await Promise.all([
    supabase
      .from("job_events")
      .select("id, kind, from_status, to_status, note, created_by, created_at, job:jobs(id, job_number, vehicle:vehicles(reg))")
      .order("created_at", { ascending: false })
      .limit(10),
    supabase.from("staff_profiles").select("id, name"),
  ]);
  const rows = (data ?? []) as unknown as FeedEvent[];
  const names = new Map((staff ?? []).map((s) => [s.id as string, (s.name as string).split(" ")[0]]));
  return (
    <section className="animate-rise rounded-2xl border bg-card p-6 hairline-top [animation-delay:180ms] sm:p-8">
      <div className="mb-5 flex items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Recent activity</h2>
          <p className="text-sm text-muted-foreground">Jobs, invoices and payments as they happen.</p>
        </div>
        <span className="relative flex size-3" aria-hidden>
          <span className="absolute inline-flex size-full animate-ping rounded-full bg-success opacity-60" />
          <span className="relative inline-flex size-3 rounded-full bg-success" />
        </span>
      </div>
      {!rows.length ? (
        <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">Nothing yet. Create a job card and it shows up here.</p>
      ) : (
        <ol className="grid gap-1">
          {rows.map((e, i) => {
            const s = FEED_STYLE[e.kind] ?? FEED_STYLE.note;
            const who = e.created_by ? names.get(e.created_by) : null;
            return (
              <li key={e.id} className="animate-rise" style={{ animationDelay: `${200 + i * 40}ms` }}>
                <Link
                  href={e.job ? `/jobs/${e.job.id}` : "/jobs"}
                  className="flex items-center gap-3 rounded-xl p-2 transition-colors hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
                >
                  <span className={cn("grid size-9 shrink-0 place-items-center rounded-xl", s.tone)}>
                    <s.icon className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{feedText(e)}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {[e.job?.vehicle?.reg && formatReg(e.job.vehicle.reg), e.job?.job_number, who].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                  <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{when(e.created_at, today)}</span>
                </Link>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
