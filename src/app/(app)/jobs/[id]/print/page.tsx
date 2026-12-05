import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { Letterhead, Paper, PlateInk } from "@/components/print/paper";
import { requireStaff } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { getSettings } from "@/lib/settings";
import { JOB_STATUS_LABELS } from "@/lib/jobs";
import { formatReg } from "@/lib/reg";
import { formatDate, formatDateTime, formatMileage, vehicleTitle, type Customer, type Job, type Vehicle } from "@/lib/records";

export const metadata: Metadata = { title: "Job sheet" };

export default function JobSheetPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<Skeleton className="mx-auto h-[297mm] max-w-[210mm]" />}>
      <JobSheet params={params} />
    </Suspense>
  );
}

function Box({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={`keep rounded-md border border-neutral-300 p-3 ${className ?? ""}`}>
      <h2 className="mb-1.5 text-[10px] font-bold tracking-[0.14em] text-neutral-500 uppercase">{label}</h2>
      {children}
    </section>
  );
}

function Lines({ n }: { n: number }) {
  return (
    <div aria-hidden>
      {Array.from({ length: n }).map((_, i) => (
        <div key={i} className="h-7 border-b border-dotted border-neutral-300" />
      ))}
    </div>
  );
}

async function JobSheet({ params }: { params: Promise<{ id: string }> }) {
  await requireStaff();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();
  const [{ data }, settings] = await Promise.all([
    supabase.from("jobs").select("*, vehicle:vehicles(*), customer:customers(*)").eq("id", id).maybeSingle(),
    getSettings(),
  ]);
  if (!data) notFound();
  const job = data as Job & { vehicle: Vehicle; customer: Customer };
  const v = job.vehicle;
  const c = job.customer;

  return (
    <Paper backHref={`/jobs/${job.id}`}>
      <Letterhead
        settings={settings}
        title="Job sheet"
        number={job.job_number}
        extra={<p className="mt-1 text-neutral-600">{JOB_STATUS_LABELS[job.status]}</p>}
      />
      <div className="grid grid-cols-2 gap-3">
        <Box label="Vehicle">
          <div className="flex items-center gap-3">
            <PlateInk reg={formatReg(v.reg)} />
            <p className="text-base font-semibold">{vehicleTitle(v)}</p>
          </div>
          <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1">
            <dt className="text-neutral-500">Colour</dt>
            <dd>{v.colour ?? "—"}</dd>
            <dt className="text-neutral-500">Year</dt>
            <dd>{v.year ?? "—"}</dd>
            <dt className="text-neutral-500">Mileage in</dt>
            <dd>{formatMileage(job.mileage_in)}</dd>
            <dt className="text-neutral-500">VIN</dt>
            <dd className="font-mono text-[11px]">{v.vin ?? "—"}</dd>
            <dt className="text-neutral-500">MOT expires</dt>
            <dd>{formatDate(v.mot_expiry_date)}</dd>
          </dl>
        </Box>
        <Box label="Customer">
          <p className="text-base font-semibold">{c.name}</p>
          {c.phone && <p>{c.phone}</p>}
          {c.email && <p>{c.email}</p>}
          {(c.address || c.postcode) && <p className="mt-1 whitespace-pre-line text-neutral-600">{[c.address, c.postcode].filter(Boolean).join("\n")}</p>}
          <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1">
            <dt className="text-neutral-500">Booked in</dt>
            <dd>{formatDateTime(job.date_in)}</dd>
            <dt className="text-neutral-500">Keeping until</dt>
            <dd>{job.keep_until ? formatDate(job.keep_until) : "Same day"}</dd>
          </dl>
        </Box>
        <Box label="Customer's problem" className="col-span-2">
          {job.fault_description ? <p className="min-h-16 whitespace-pre-line">{job.fault_description}</p> : <Lines n={3} />}
        </Box>
        <Box label="Work carried out" className="col-span-2">
          {job.work_carried_out ? <p className="min-h-24 whitespace-pre-line">{job.work_carried_out}</p> : <Lines n={7} />}
        </Box>
        <Box label="Parts used" className="col-span-2">
          <table className="w-full">
            <thead>
              <tr className="text-left text-[10px] tracking-wider text-neutral-500 uppercase">
                <th className="w-[60%] pb-1 font-semibold">Part</th>
                <th className="pb-1 font-semibold">Part no.</th>
                <th className="w-16 pb-1 font-semibold">Qty</th>
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: 6 }).map((_, i) => (
                <tr key={i} className="h-7 border-b border-dotted border-neutral-300">
                  <td />
                  <td />
                  <td />
                </tr>
              ))}
            </tbody>
          </table>
        </Box>
        <Box label="Mechanic">
          <Lines n={1} />
          <p className="mt-1 text-[10px] text-neutral-500">Name and signature</p>
        </Box>
        <Box label="Time spent / mileage out">
          <Lines n={1} />
        </Box>
      </div>
      <p className="mt-6 text-[11px] text-neutral-500">
        Printed {formatDateTime(new Date().toISOString())}. {settings.trading_name ?? settings.business_name}.
      </p>
    </Paper>
  );
}
