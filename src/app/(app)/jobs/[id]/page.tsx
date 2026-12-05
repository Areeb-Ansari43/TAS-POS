import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ClipboardCheckIcon, ArrowRightLeftIcon, BanknoteIcon, CheckCircle2Icon, FileTextIcon, MessageSquareIcon, PlusCircleIcon, PrinterIcon, ReceiptIcon, UserIcon, XCircleIcon } from "lucide-react";
import { Section } from "@/components/form/field";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Plate } from "@/components/brand/plate";
import { JobStatusBadge, KeepBadge } from "@/components/records/job-status";
import { InvoiceStatusBadge } from "@/components/records/invoice-status";
import { VehicleStatusChips } from "@/components/records/vehicle-status";
import { DetailList } from "@/components/records/detail-list";
import { requireStaff } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { formatPence } from "@/lib/money";
import { JOB_STATUS_LABELS } from "@/lib/jobs";
import { formatDate, formatDateTime, formatMileage, friendlyDay, vehicleTitle, type Customer, type Job, type JobEvent, type MotRecord, type Vehicle } from "@/lib/records";
import { MotPanel } from "./mot-panel";
import { JobDetailsForm, JobStatusControls, NewEstimateButton, NoteForm } from "./job-controls";

export const metadata: Metadata = { title: "Job card" };

export default function JobPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<Skeleton className="h-96 rounded-2xl" />}>
      <JobDetail params={params} />
    </Suspense>
  );
}

type InvoiceRow = {
  id: string;
  invoice_number: string | null;
  status: string;
  total_pence: number;
  balance_due_pence: number;
  issue_date: string | null;
  created_at: string;
  void_reason: string | null;
};

type EstimateRow = {
  id: string;
  invoice_number: string | null;
  status: "draft" | "issued" | "void";
  total_pence: number;
  issue_date: string | null;
  approved_at: string | null;
  declined_at: string | null;
  created_at: string;
};

async function JobDetail({ params }: { params: Promise<{ id: string }> }) {
  await requireStaff();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();
  const [{ data }, { data: events }, { data: estimates }, { data: team }, { data: invoices }, { data: mot }] = await Promise.all([
    supabase.from("jobs").select("*, vehicle:vehicles(*), customer:customers(*)").eq("id", id).maybeSingle(),
    supabase.from("job_events").select("*").eq("job_id", id).order("created_at", { ascending: false }).limit(100),
    supabase
      .from("invoices")
      .select("id, invoice_number, status, total_pence, issue_date, approved_at, declined_at, created_at")
      .eq("job_id", id)
      .eq("kind", "estimate")
      .order("created_at", { ascending: false }),
    supabase.from("staff_profiles").select("id, name"),
    supabase
      .from("invoices")
      .select("id, invoice_number, status, total_pence, balance_due_pence, issue_date, created_at, void_reason")
      .eq("job_id", id)
      .eq("kind", "invoice")
      .order("created_at", { ascending: false }),
    supabase.from("mot_records").select("*").eq("job_id", id).maybeSingle(),
  ]);
  if (!data) notFound();
  const job = data as Job & { vehicle: Vehicle; customer: Customer };
  const names = new Map((team ?? []).map((s) => [s.id as string, s.name as string]));
  const ests = (estimates ?? []) as EstimateRow[];
  const locked = job.status === "collected" || job.status === "cancelled";
  const hasDraft = ests.some((e) => e.status === "draft");
  const invs = (invoices ?? []) as InvoiceRow[];
  const live = invs.find((i) => i.status !== "void") ?? null;

  return (
    <div className="animate-rise">
      <header className="mb-8 flex flex-wrap items-end justify-between gap-6">
        <div className="grid gap-3">
          <p className="flex items-center gap-3 text-xs font-bold tracking-[0.18em] text-primary uppercase">
            Job card <span className="font-mono tracking-normal text-muted-foreground">{job.job_number}</span>
          </p>
          <div className="flex flex-wrap items-center gap-4">
            <Plate reg={job.vehicle.reg} size="lg" />
            <JobStatusBadge status={job.status} size="lg" />
          </div>
          <h1 className="font-display text-3xl font-extrabold uppercase italic sm:text-4xl">{vehicleTitle(job.vehicle)}</h1>
          <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-muted-foreground">
            <span>In {friendlyDay(job.date_in)}, {formatDate(job.date_in, { hour: "2-digit", minute: "2-digit" })}</span>
            {job.collected_at && <span>Completed {friendlyDay(job.collected_at)}</span>}
            <KeepBadge keepUntil={job.keep_until} status={job.status} />
          </p>
          {job.status === "cancelled" && job.cancelled_reason && (
            <p className="flex items-center gap-2 text-sm text-destructive">
              <XCircleIcon className="size-4" /> Cancelled: {job.cancelled_reason}
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild size="xl" variant="ghost">
            <Link href={`/jobs/${job.id}/print`} target="_blank">
              <PrinterIcon /> Job sheet
            </Link>
          </Button>
          <JobStatusControls job={job} invoiceId={live?.id ?? null} />
        </div>
      </header>

      <div className="grid gap-6 xl:grid-cols-[1.15fr_1fr]">
        <div className="grid content-start gap-6">
          {invs.length > 0 && (
            <Section title="Invoice" description={live?.status === "draft" ? "Check the prices, then issue it and take payment." : undefined}>
              <div className="grid gap-3">
                {invs.map((i) => (
                  <Link
                    key={i.id}
                    href={`/invoices/${i.id}`}
                    className="flex flex-wrap items-center gap-3 rounded-xl border bg-black/20 p-3.5 transition-colors hover:border-white/15 hover:bg-accent"
                  >
                    <ReceiptIcon className="size-5 text-primary" />
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">{i.invoice_number ?? "Draft invoice"}</p>
                      <p className="text-sm text-muted-foreground">{i.status === "void" ? `Void: ${i.void_reason}` : i.issue_date ? `Issued ${formatDate(i.issue_date)}` : "Not issued yet"}</p>
                    </div>
                    <InvoiceStatusBadge status={i.status} total={i.total_pence} balance={i.balance_due_pence} />
                  </Link>
                ))}
              </div>
            </Section>
          )}
          {(job.is_mot || mot) && (
            <Section title="MOT" description={mot ? undefined : "Record the result once the test is done. A pass moves the car's MOT expiry forward."}>
              <MotPanel jobId={job.id} record={(mot as MotRecord | null) ?? null} mileageIn={job.mileage_in} currentExpiry={job.vehicle.mot_expiry_date} locked={job.status === "cancelled"} />
            </Section>
          )}
          <Section title="Estimates" description="A price for the customer to agree before the work. Once they approve, its lines are copied onto the invoice when you complete the job.">
            <div className="grid gap-3">
              {ests.map((e) => (
                <Link
                  key={e.id}
                  href={`/estimates/${e.id}`}
                  className="flex flex-wrap items-center gap-3 rounded-xl border bg-black/20 p-3.5 transition-colors hover:border-white/15 hover:bg-accent"
                >
                  <FileTextIcon className="size-5 text-muted-foreground" />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{e.invoice_number ?? "Draft estimate"}</p>
                    <p className="text-sm text-muted-foreground">{e.issue_date ? `Issued ${formatDate(e.issue_date)}` : `Started ${formatDate(e.created_at)}`}</p>
                  </div>
                  {e.approved_at ? (
                    <Badge variant="success">Approved</Badge>
                  ) : e.declined_at ? (
                    <Badge variant="destructive">Declined</Badge>
                  ) : e.status === "void" ? (
                    <Badge variant="outline">Void</Badge>
                  ) : e.status === "issued" ? (
                    <Badge variant="warning">Awaiting approval</Badge>
                  ) : (
                    <Badge variant="secondary">Draft</Badge>
                  )}
                  <span className="font-semibold tabular-nums">{formatPence(e.total_pence)}</span>
                </Link>
              ))}
              {!locked && !live && <div>{hasDraft ? null : <NewEstimateButton jobId={job.id} variant="outline" label={ests.length ? "Another estimate" : "Build estimate"} />}</div>}
              {locked && !ests.length && <p className="text-sm text-muted-foreground">No estimates were made for this job.</p>}
            </div>
          </Section>
          <Section title="Job details">
            <JobDetailsForm job={job} locked={locked} key={job.id} />
          </Section>
        </div>

        <div className="grid content-start gap-6">
          <Section title="Customer & vehicle">
            <div className="grid gap-3">
              <Link href={`/customers/${job.customer.id}`} className="flex items-center gap-3 rounded-xl border bg-black/20 p-3.5 transition-colors hover:border-white/15 hover:bg-accent">
                <span className="grid size-10 place-items-center rounded-lg bg-primary/15 text-primary">
                  <UserIcon className="size-5" />
                </span>
                <div className="min-w-0">
                  <p className="font-semibold">{job.customer.name}</p>
                  <p className="truncate text-sm text-muted-foreground">{[job.customer.phone, job.customer.email].filter(Boolean).join(" · ") || "No contact details"}</p>
                </div>
              </Link>
              <Link href={`/vehicles/${job.vehicle.id}`} className="grid gap-3 rounded-xl border bg-black/20 p-3.5 transition-colors hover:border-white/15 hover:bg-accent">
                <div className="flex items-center gap-3">
                  <Plate reg={job.vehicle.reg} size="sm" />
                  <p className="font-semibold">{vehicleTitle(job.vehicle)}</p>
                </div>
                <VehicleStatusChips motExpiry={job.vehicle.mot_expiry_date} motStatus={job.vehicle.mot_status} taxDue={job.vehicle.tax_due_date} taxStatus={job.vehicle.tax_status} />
              </Link>
              <DetailList
                className="mt-2"
                items={[
                  ["Mileage in", formatMileage(job.mileage_in)],
                  ["Colour", job.vehicle.colour],
                  ["Year", job.vehicle.year],
                  ["VIN", job.vehicle.vin],
                ]}
              />
            </div>
          </Section>
          <Section title="Timeline">
            {!locked && <NoteForm jobId={job.id} />}
            <ol className="mt-5 grid gap-4 border-l border-white/10 pl-5">
              {((events ?? []) as JobEvent[]).map((e) => {
                const Icon =
                  e.kind === "note"
                    ? MessageSquareIcon
                    : e.kind === "created"
                      ? PlusCircleIcon
                      : e.kind === "mot"
                        ? ClipboardCheckIcon
                      : e.kind === "payment"
                        ? BanknoteIcon
                        : e.kind.startsWith("invoice")
                          ? ReceiptIcon
                          : e.kind.startsWith("estimate")
                            ? e.kind === "estimate_approved"
                              ? CheckCircle2Icon
                              : FileTextIcon
                            : ArrowRightLeftIcon;
                return (
                  <li key={e.id} className="relative">
                    <span className="absolute top-0.5 -left-[31px] grid size-5 place-items-center rounded-full border bg-card">
                      <Icon className="size-3 text-muted-foreground" />
                    </span>
                    <p className="text-[15px]">
                      {e.kind === "status" && e.from_status && e.to_status ? (
                        <>
                          {JOB_STATUS_LABELS[e.from_status]} → <span className="font-semibold">{JOB_STATUS_LABELS[e.to_status]}</span>
                          {e.note && <span className="text-muted-foreground"> · {e.note}</span>}
                        </>
                      ) : e.kind === "created" ? (
                        `Job card created${e.to_status ? ` as ${JOB_STATUS_LABELS[e.to_status].toLowerCase()}` : ""}`
                      ) : (
                        e.note
                      )}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {formatDateTime(e.created_at)}
                      {e.created_by && names.get(e.created_by) && ` · ${names.get(e.created_by)}`}
                    </p>
                  </li>
                );
              })}
            </ol>
          </Section>
        </div>
      </div>
    </div>
  );
}
