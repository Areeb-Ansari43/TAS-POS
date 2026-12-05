import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { Letterhead, Paper, PlateInk } from "@/components/print/paper";
import { DocumentLinesTable } from "@/components/print/document-lines";
import { requireStaff } from "@/lib/auth/session";
import { getSettings, type BusinessSettings } from "@/lib/settings";
import { loadInvoice, successfulPayments } from "@/lib/invoices";
import { formatPence } from "@/lib/money";
import { formatReg } from "@/lib/reg";
import { formatDate, formatMileage, PAYMENT_METHOD_LABELS } from "@/lib/records";

export const metadata: Metadata = { title: "Invoice" };

export default function InvoicePrintPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<Skeleton className="mx-auto h-[297mm] max-w-[210mm]" />}>
      <InvoicePrint params={params} />
    </Suspense>
  );
}

async function InvoicePrint({ params }: { params: Promise<{ id: string }> }) {
  await requireStaff();
  const { id } = await params;
  const [loaded, live] = await Promise.all([loadInvoice(id), getSettings()]);
  if (!loaded) notFound();
  const { invoice: inv, lines, payments } = loaded;
  const snap = (inv.business_snapshot ?? {}) as Record<string, unknown>;
  const settings = { ...live, ...snap } as BusinessSettings;
  const terms = (snap.terms_and_conditions as string | null | undefined) ?? live.terms_and_conditions;
  const footer = (snap.footer as string | null | undefined) ?? live.invoice_footer;
  const received = successfulPayments(payments);
  const owing = inv.balance_due_pence > 0 && inv.status !== "void" && inv.status !== "draft";

  return (
    <Paper backHref={`/invoices/${inv.id}`} className="relative">
      {(inv.status === "paid" || inv.status === "void") && (
        <span
          aria-hidden
          className={`absolute top-[60mm] right-[18mm] -rotate-12 rounded-lg border-4 px-4 py-1 text-4xl font-black tracking-widest uppercase opacity-80 [print-color-adjust:exact] ${inv.status === "paid" ? "border-emerald-600 text-emerald-600" : "border-red-600 text-red-600"}`}
        >
          {inv.status === "paid" ? "Paid" : "Void"}
        </span>
      )}
      <Letterhead
        settings={settings}
        title={inv.status === "draft" ? "Draft invoice" : "Invoice"}
        number={inv.invoice_number}
        extra={
          inv.issue_date && (
            <div className="mt-2 text-neutral-600">
              <p>Date {formatDate(inv.issue_date)}</p>
              {owing && <p>Due {formatDate(inv.due_date)}</p>}
            </div>
          )
        }
      />
      <div className="mb-6 grid grid-cols-2 gap-6">
        <div>
          <p className="mb-1 text-[10px] font-bold tracking-[0.14em] text-neutral-500 uppercase">Bill to</p>
          <p className="text-base font-semibold">{inv.customer_name}</p>
          {inv.customer_address && <p className="whitespace-pre-line text-neutral-700">{inv.customer_address}</p>}
          {inv.customer_phone && <p className="text-neutral-700">{inv.customer_phone}</p>}
          {inv.customer_email && <p className="text-neutral-700">{inv.customer_email}</p>}
        </div>
        <div>
          <p className="mb-1 text-[10px] font-bold tracking-[0.14em] text-neutral-500 uppercase">Vehicle</p>
          <div className="flex items-center gap-3">
            <PlateInk reg={formatReg(inv.vehicle_reg)} />
            <span className="font-semibold">{inv.vehicle_make_model ?? [inv.vehicle?.make, inv.vehicle?.model].filter(Boolean).join(" ")}</span>
          </div>
          {inv.mileage !== null && <p className="mt-1 text-neutral-700">Mileage {formatMileage(inv.mileage)}</p>}
          {inv.job && <p className="text-neutral-700">Job {inv.job.job_number}</p>}
        </div>
      </div>

      <DocumentLinesTable lines={lines} vatRegistered={Boolean(settings.vat_registered)} discountPence={inv.discount_pence} />

      {received.length > 0 && (
        <dl className="keep mt-2 ml-auto grid w-72 gap-1 tabular-nums">
          {received.map((p) => (
            <div key={p.id} className="flex justify-between text-emerald-700 [print-color-adjust:exact]">
              <dt>
                Paid by {PAYMENT_METHOD_LABELS[p.method].toLowerCase()} {p.paid_at && formatDate(p.paid_at)}
              </dt>
              <dd>−{formatPence(p.amount_pence)}</dd>
            </div>
          ))}
          <div className="mt-1 flex justify-between border-t border-neutral-400 pt-1 font-bold">
            <dt>Balance due</dt>
            <dd>{formatPence(inv.balance_due_pence)}</dd>
          </div>
        </dl>
      )}

      {inv.notes && <p className="keep mt-6 whitespace-pre-line text-neutral-700">{inv.notes}</p>}

      {owing && (
        <section className="keep mt-8 rounded-md border border-neutral-300 p-4">
          <p className="mb-1 text-[10px] font-bold tracking-[0.14em] text-neutral-500 uppercase">How to pay</p>
          {settings.payment_terms && <p className="text-neutral-700">{settings.payment_terms}</p>}
          {settings.bank_account_number && (
            <p className="mt-1 text-neutral-700">
              {settings.bank_account_name} · Sort code {settings.bank_sort_code} · Account {settings.bank_account_number} · Reference {inv.invoice_number}
            </p>
          )}
        </section>
      )}
      {terms && <p className="mt-6 text-[10px] whitespace-pre-line text-neutral-500">{terms}</p>}
      {footer && <p className="mt-4 text-center text-[11px] text-neutral-500">{footer}</p>}
    </Paper>
  );
}
