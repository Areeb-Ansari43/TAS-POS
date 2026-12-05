import { LoadError } from "@/components/records/load-error";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AlertTriangleIcon, ClipboardListIcon, ClipboardPlusIcon, GaugeIcon, UserIcon } from "lucide-react";
import { Section } from "@/components/form/field";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Plate } from "@/components/brand/plate";
import { VehicleStatusChips } from "@/components/records/vehicle-status";
import { DetailList } from "@/components/records/detail-list";
import { JOB_LIST_SELECT, JobList, type JobListItem } from "@/components/records/job-list";
import { EmptyState } from "@/components/records/empty-state";
import { requireStaff } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatDateTime, formatMileage, MOT_RESULT_LABELS, vehicleTitle, type MotRecord, type Vehicle } from "@/lib/records";
import { RefreshLookupButton, VehicleForm } from "./vehicle-form";

export const metadata: Metadata = { title: "Vehicle" };

export default function VehiclePage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<Skeleton className="h-96 rounded-2xl" />}>
      <VehicleDetail params={params} />
    </Suspense>
  );
}

type Owner = { id: string; name: string; phone: string | null; email: string | null; postcode: string | null };

async function VehicleDetail({ params }: { params: Promise<{ id: string }> }) {
  await requireStaff();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();
  const [{ data }, { data: jobs, error: jobsError }, { data: ourMots }] = await Promise.all([
    supabase.from("vehicles").select("*, customer:customers(id, name, phone, email, postcode)").eq("id", id).maybeSingle(),
    supabase
      .from("jobs")
      .select(JOB_LIST_SELECT)
      .eq("vehicle_id", id)
      .order("date_in", { ascending: false })
      .limit(50),
    supabase.from("mot_records").select("*, job:jobs(job_number)").eq("vehicle_id", id).order("test_date", { ascending: false }).limit(30),
  ]);
  if (!data) notFound();
  const v = data as Vehicle & { customer: Owner | null };
  const tests = v.mot_tests ?? [];
  const ours = (ourMots ?? []) as (MotRecord & { job: { job_number: string } | null })[];

  return (
    <div className="animate-rise">
      <header className="mb-8 flex flex-wrap items-end justify-between gap-6">
        <div className="grid gap-4">
          <p className="text-xs font-semibold tracking-[0.18em] text-primary uppercase">Vehicle</p>
          <Plate reg={v.reg} size="lg" />
          <div>
            <h1 className="font-display text-3xl font-extrabold uppercase italic sm:text-4xl">{vehicleTitle(v)}</h1>
            <p className="mt-1 text-muted-foreground">{[v.colour, v.year, v.fuel_type].filter(Boolean).join(" · ") || "No details yet"}</p>
          </div>
          <VehicleStatusChips motExpiry={v.mot_expiry_date} motStatus={v.mot_status} taxDue={v.tax_due_date} taxStatus={v.tax_status} />
        </div>
        <div className="flex flex-wrap gap-2">
          <RefreshLookupButton id={v.id} />
          <Button asChild size="lg">
            <Link href={`/jobs/new?reg=${encodeURIComponent(v.reg)}${v.customer ? `&customer=${v.customer.id}` : ""}`}>
              <ClipboardPlusIcon /> New job card
            </Link>
          </Button>
        </div>
      </header>

      <div className="grid gap-6 xl:grid-cols-[1fr_1.1fr]">
        <div className="grid content-start gap-6">
          <Section title="Owner">
            {v.customer ? (
              <Link href={`/customers/${v.customer.id}`} className="flex items-center gap-3 rounded-xl border bg-black/20 p-3.5 transition-colors hover:border-white/15 hover:bg-accent">
                <span className="grid size-10 place-items-center rounded-lg bg-primary/15 text-primary">
                  <UserIcon className="size-5" />
                </span>
                <div className="min-w-0">
                  <p className="font-semibold">{v.customer.name}</p>
                  <p className="text-sm text-muted-foreground">{[v.customer.phone, v.customer.email].filter(Boolean).join(" · ") || "No contact details"}</p>
                </div>
              </Link>
            ) : (
              <p className="text-muted-foreground">No owner on record. Pick one in the details below.</p>
            )}
          </Section>
          <Section title="Job history">
            {jobsError ? (
              <LoadError what="this car's jobs" />
            ) : !jobs?.length ? (
              <EmptyState icon={ClipboardListIcon} title="No jobs yet" className="py-8" />
            ) : (
              <JobList jobs={jobs as unknown as JobListItem[]} show="customer" />
            )}
          </Section>
          <Section
            title="MOT history"
            description={[ours.length ? "MOTs done here are marked “Our MOT”." : null, v.looked_up_at ? `DVSA history checked ${formatDateTime(v.looked_up_at)}.` : "DVSA history appears once MOT lookups are set up."].filter(Boolean).join(" ")}
          >
            {ours.length > 0 && (
              <ol className="mb-3 grid gap-3">
                {ours.map((m) => (
                  <OurMot key={m.id} m={m} />
                ))}
              </ol>
            )}
            {!tests.length ? (
              !ours.length && <EmptyState icon={GaugeIcon} title="No MOT history" description="Mark a job card as an MOT and record the result: it shows here." className="py-8" />
            ) : (
              <ol className="grid gap-3">
                {tests.slice(0, 12).map((t, i) => {
                  const passed = /pass/i.test(t.result ?? "");
                  return (
                    <li key={t.testNumber ?? i} className="rounded-xl border bg-black/20 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-semibold">{formatDate(t.date)}</p>
                        <Badge variant={passed ? "success" : "destructive"}>{passed ? "Pass" : (t.result ?? "Fail")}</Badge>
                      </div>
                      <p className="mt-1 text-sm text-muted-foreground">
                        {t.mileage !== null ? formatMileage(t.mileage, t.unit) : "Mileage not recorded"}
                        {t.expiry && ` · expires ${formatDate(t.expiry)}`}
                      </p>
                      {t.defects.length > 0 && (
                        <ul className="mt-3 grid gap-1.5 text-sm">
                          {t.defects.map((d, j) => (
                            <li key={j} className="flex gap-2">
                              <AlertTriangleIcon className={d.dangerous || /major|dangerous|fail/i.test(d.type ?? "") ? "mt-0.5 size-4 shrink-0 text-destructive" : "mt-0.5 size-4 shrink-0 text-warning"} />
                              <span>
                                {d.type && <span className="font-semibold capitalize">{d.type.toLowerCase()}: </span>}
                                {d.text}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </li>
                  );
                })}
              </ol>
            )}
          </Section>
        </div>
        <div className="grid content-start gap-6">
          <Section title="At a glance">
            <DetailList
              items={[
                ["Mileage", formatMileage(v.last_mileage)],
                ["Engine", v.engine_cc ? `${v.engine_cc} cc` : "—"],
                ["Fuel", v.fuel_type ?? "—"],
                ["First registered", v.first_registered ? formatDate(`${v.first_registered}-01`, { month: "long", year: "numeric" }) : "—"],
                ["MOT expires", formatDate(v.mot_expiry_date)],
                ["Tax", v.tax_status ? `${v.tax_status}${v.tax_due_date ? `, due ${formatDate(v.tax_due_date)}` : ""}` : "—"],
              ]}
            />
          </Section>
          <Section title="Details">
            <VehicleForm vehicle={v} owner={v.customer} key={v.id} />
          </Section>
        </div>
      </div>
    </div>
  );
}

function OurMot({ m }: { m: MotRecord & { job: { job_number: string } | null } }) {
  const variant = m.result === "fail" ? "destructive" : m.result === "pass" ? "success" : "warning";
  return (
    <li className="relative overflow-hidden rounded-xl border border-primary/30 bg-primary/5 p-4">
      <span className="absolute inset-y-0 left-0 w-1 bg-primary" aria-hidden />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 font-semibold">
          {formatDate(m.test_date)}
          <span className="rounded-full bg-primary px-2 py-0.5 text-[10px] font-extrabold tracking-wider text-primary-foreground uppercase">Our MOT</span>
        </p>
        <Badge variant={variant}>{MOT_RESULT_LABELS[m.result]}</Badge>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">
        {m.mileage !== null ? formatMileage(m.mileage) : "Mileage not recorded"}
        {m.expiry_date && ` · valid until ${formatDate(m.expiry_date)}`}
        {m.certificate_number && ` · cert ${m.certificate_number}`}
        {m.job && (
          <>
            {" · "}
            <Link href={`/jobs/${m.job_id}`} className="font-medium text-foreground underline-offset-4 hover:underline">
              {m.job.job_number}
            </Link>
          </>
        )}
      </p>
      {(m.failure_reasons || m.advisories) && (
        <ul className="mt-3 grid gap-1.5 text-sm">
          {[...(m.failure_reasons ?? "").split("\n").map((t) => ({ t, fail: true })), ...(m.advisories ?? "").split("\n").map((t) => ({ t, fail: false }))]
            .filter((x) => x.t.trim())
            .map((x, i) => (
              <li key={i} className="flex gap-2">
                <AlertTriangleIcon className={x.fail ? "mt-0.5 size-4 shrink-0 text-destructive" : "mt-0.5 size-4 shrink-0 text-warning"} />
                <span>
                  <span className="font-semibold">{x.fail ? "Fail: " : "Advisory: "}</span>
                  {x.t}
                </span>
              </li>
            ))}
        </ul>
      )}
    </li>
  );
}
