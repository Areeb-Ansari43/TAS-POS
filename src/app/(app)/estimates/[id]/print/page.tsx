import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { Letterhead, Paper, PlateInk } from "@/components/print/paper";
import { DocumentLinesTable } from "@/components/print/document-lines";
import { requireStaff } from "@/lib/auth/session";
import { getSettings, type BusinessSettings } from "@/lib/settings";
import { loadEstimate } from "@/lib/estimates";
import { formatReg } from "@/lib/reg";
import { formatDate, formatDateTime, formatMileage } from "@/lib/records";

export const metadata: Metadata = { title: "Estimate" };

export default function EstimatePrintPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<Skeleton className="mx-auto h-[297mm] max-w-[210mm]" />}>
      <EstimatePrint params={params} />
    </Suspense>
  );
}

async function EstimatePrint({ params }: { params: Promise<{ id: string }> }) {
  await requireStaff();
  const { id } = await params;
  const [loaded, live] = await Promise.all([loadEstimate(id), getSettings()]);
  if (!loaded) notFound();
  const { estimate: e, lines, signatureUrl } = loaded;
  // Issued estimates print with the business details as they were when issued.
  const settings = { ...live, ...(e.business_snapshot ?? {}) } as BusinessSettings;
  const terms = (e.business_snapshot?.terms_and_conditions as string | null | undefined) ?? live.terms_and_conditions;

  return (
    <Paper backHref={`/estimates/${e.id}`}>
      <Letterhead
        settings={settings}
        title={e.status === "draft" ? "Draft estimate" : "Estimate"}
        number={e.invoice_number}
        extra={
          e.issue_date && (
            <div className="mt-2 text-neutral-600">
              <p>Date {formatDate(e.issue_date)}</p>
              <p>Valid until {formatDate(e.due_date)}</p>
            </div>
          )
        }
      />
      <div className="mb-6 grid grid-cols-2 gap-6">
        <div>
          <p className="mb-1 text-[10px] font-bold tracking-[0.14em] text-neutral-500 uppercase">For</p>
          <p className="text-base font-semibold">{e.customer_name}</p>
          {e.customer_address && <p className="whitespace-pre-line text-neutral-700">{e.customer_address}</p>}
          {e.customer_phone && <p className="text-neutral-700">{e.customer_phone}</p>}
          {e.customer_email && <p className="text-neutral-700">{e.customer_email}</p>}
        </div>
        <div>
          <p className="mb-1 text-[10px] font-bold tracking-[0.14em] text-neutral-500 uppercase">Vehicle</p>
          <div className="flex items-center gap-3">
            <PlateInk reg={formatReg(e.vehicle_reg)} />
            <span className="font-semibold">{e.vehicle_make_model ?? [e.vehicle?.make, e.vehicle?.model].filter(Boolean).join(" ")}</span>
          </div>
          {e.mileage !== null && <p className="mt-1 text-neutral-700">Mileage {formatMileage(e.mileage)}</p>}
          {e.job && <p className="text-neutral-700">Job {e.job.job_number}</p>}
        </div>
      </div>

      <DocumentLinesTable lines={lines} vatRegistered={Boolean(settings.vat_registered)} />
      {e.notes && <p className="keep mt-6 whitespace-pre-line text-neutral-700">{e.notes}</p>}

      <section className="keep mt-8 grid grid-cols-[1fr_16rem] gap-6 rounded-md border border-neutral-300 p-4">
        <div>
          <p className="mb-1 text-[10px] font-bold tracking-[0.14em] text-neutral-500 uppercase">Customer approval</p>
          <p className="text-neutral-700">I agree to the work and prices above.</p>
          {e.approved_at ? (
            <p className="mt-3">
              <span className="font-semibold">{e.approved_by_name}</span>
              <span className="text-neutral-600"> · {formatDateTime(e.approved_at)}</span>
            </p>
          ) : (
            <p className="mt-6 text-neutral-500">Name ……………………………………… Date …………………</p>
          )}
        </div>
        <div className="grid h-24 place-items-center border-b border-neutral-400">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {signatureUrl && <img src={signatureUrl} alt="Customer signature" className="max-h-24 w-auto" />}
        </div>
      </section>
      {terms && <p className="mt-6 text-[10px] whitespace-pre-line text-neutral-500">{terms}</p>}
    </Paper>
  );
}
