import type { Metadata } from "next";
import { publicInvoiceUrl } from "@/lib/hosts";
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
import { QrCode } from "@/components/records/qr-code";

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
  const publicUrl = publicInvoiceUrl(inv.public_token);

  const name = settings.trading_name ?? settings.business_name;
  const refunds = loaded.refunds.filter((r) => r.status === "successful");
  const pill =
    inv.status === "paid"
      ? { text: "Paid", tone: "green" as const }
      : inv.status === "void"
        ? { text: "Void", tone: "red" as const }
        : inv.status === "refunded"
          ? { text: "Refunded", tone: "red" as const }
          : inv.status === "draft"
            ? { text: "Draft", tone: "grey" as const }
            : inv.status === "part_paid"
              ? { text: "Part paid", tone: "orange" as const }
              : { text: "Payment due", tone: "orange" as const };
  const facts: [string, string][] = [
    ["Invoice no.", inv.invoice_number ?? "Draft"],
    ["Issued", inv.issue_date ? formatDate(inv.issue_date) : "—"],
    inv.status === "paid" && inv.paid_at ? ["Paid on", formatDate(inv.paid_at)] : ["Due", inv.due_date ? formatDate(inv.due_date) : "On receipt"],
    ["Job", inv.job?.job_number ?? "—"],
  ];
  const boxTone = inv.status === "paid" ? "bg-emerald-600" : inv.status === "void" || inv.status === "refunded" ? "bg-red-600" : inv.status === "draft" ? "bg-neutral-500" : "bg-[#F56404]";

  return (
    <Paper backHref={`/invoices/${inv.id}`} className="relative flex flex-col overflow-hidden">
      {(inv.status === "void" || inv.status === "draft") && (
        <span aria-hidden className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 -rotate-[35deg] text-[150px] font-black tracking-widest text-neutral-900/[0.06] uppercase italic">
          {inv.status}
        </span>
      )}
      <Letterhead settings={settings} title={inv.status === "draft" ? "Draft invoice" : "Invoice"} number={inv.invoice_number} pill={pill} />

      <div className="mb-6 grid grid-cols-2 gap-8">
        <div>
          <p className="mb-1.5 text-[10px] font-bold tracking-[0.14em] text-[#F56404] uppercase">Bill to</p>
          <p className="text-base font-bold">{inv.customer_name}</p>
          {inv.customer_address && <p className="whitespace-pre-line text-neutral-600">{inv.customer_address}</p>}
          {inv.customer_phone && <p className="text-neutral-600">{inv.customer_phone}</p>}
          {inv.customer_email && <p className="text-neutral-600">{inv.customer_email}</p>}
        </div>
        <div>
          <p className="mb-1.5 text-[10px] font-bold tracking-[0.14em] text-[#F56404] uppercase">Vehicle</p>
          <PlateInk reg={formatReg(inv.vehicle_reg)} />
          <p className="mt-1.5 font-bold">{inv.vehicle_make_model ?? [inv.vehicle?.make, inv.vehicle?.model].filter(Boolean).join(" ")}</p>
          {inv.mileage !== null && <p className="text-neutral-600">Mileage {formatMileage(inv.mileage)}</p>}
        </div>
      </div>

      <dl className="keep mb-7 grid grid-cols-4 overflow-hidden rounded-lg bg-neutral-100 [print-color-adjust:exact]">
        {facts.map(([k, v], i) => (
          <div key={k} className={i ? "border-l border-neutral-300 px-4 py-2.5" : "px-4 py-2.5"}>
            <dt className="text-[9px] font-bold tracking-[0.14em] text-neutral-500 uppercase">{k}</dt>
            <dd className="font-bold">{v}</dd>
          </div>
        ))}
      </dl>

      <DocumentLinesTable lines={lines} vatRegistered={Boolean(settings.vat_registered)} discountPence={inv.discount_pence} />

      <div className="keep mt-4 grid grid-cols-[1fr_18rem] items-start gap-8">
        <div>
          {(received.length > 0 || refunds.length > 0) && (
            <>
              <p className="mb-1.5 text-[10px] font-bold tracking-[0.14em] text-emerald-700 uppercase">Payments received</p>
              <ul className="grid gap-1 tabular-nums">
                {received.map((p) => (
                  <li key={p.id} className="flex justify-between gap-4">
                    <span className="font-semibold">
                      {PAYMENT_METHOD_LABELS[p.method]}
                      {p.card_type && ` ${p.card_type}${p.last_4 ? ` •••• ${p.last_4}` : ""}`}
                      <span className="ml-2 font-normal text-neutral-500">{p.paid_at && formatDate(p.paid_at)}</span>
                    </span>
                    <span className="font-semibold text-emerald-700">{formatPence(p.amount_pence)}</span>
                  </li>
                ))}
                {refunds.map((r) => (
                  <li key={r.id} className="flex justify-between gap-4 text-red-700">
                    <span className="font-semibold">
                      Refund <span className="ml-2 font-normal text-neutral-500">{formatDate(r.created_at)}</span>
                    </span>
                    <span className="font-semibold">−{formatPence(r.amount_pence)}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
        <div className={`rounded-xl px-5 py-4 text-white [print-color-adjust:exact] ${boxTone}`}>
          <p className="text-[10px] font-bold tracking-[0.14em] uppercase opacity-90">
            {inv.status === "paid" ? "Paid in full" : inv.status === "void" ? "This invoice is void" : inv.status === "refunded" ? "Refunded" : owing ? "Amount due" : "Balance"}
          </p>
          <div className="mt-1 flex items-end justify-between gap-3">
            <span className="text-sm font-semibold">{inv.status === "paid" ? "Thank you!" : inv.status === "void" ? inv.void_reason : owing && inv.due_date ? `by ${formatDate(inv.due_date)}` : ""}</span>
            <span className="text-3xl font-black tabular-nums">{formatPence(inv.status === "paid" ? inv.total_pence : inv.status === "refunded" ? inv.refunded_pence : inv.balance_due_pence)}</span>
          </div>
        </div>
      </div>

      {inv.notes && (
        <section className="keep mt-6 rounded-lg bg-[#FEEFE4] p-4 [print-color-adjust:exact]">
          <p className="mb-1 text-[10px] font-bold tracking-[0.14em] text-[#F56404] uppercase">Notes</p>
          <p className="whitespace-pre-line text-neutral-800">{inv.notes}</p>
        </section>
      )}

      <div className="keep mt-6 grid grid-cols-[1fr_auto] gap-4">
        {owing ? (
          <section className="relative rounded-xl border border-neutral-300 p-4 pl-5">
            <span className="absolute inset-y-3 left-0 w-[3px] rounded-full bg-[#F56404] [print-color-adjust:exact]" />
            <p className="mb-2 text-[10px] font-bold tracking-[0.14em] text-[#F56404] uppercase">How to pay</p>
            {settings.bank_account_number && (
              <dl className="grid grid-cols-[7rem_1fr] gap-y-0.5">
                {[
                  ["Account name", settings.bank_account_name],
                  ["Sort code", settings.bank_sort_code],
                  ["Account no.", settings.bank_account_number],
                  ["Reference", inv.invoice_number],
                ]
                  .filter(([, v]) => v)
                  .map(([k, v]) => (
                    <div key={k} className="contents">
                      <dt className="text-neutral-500">{k}</dt>
                      <dd className="font-bold">{v}</dd>
                    </div>
                  ))}
              </dl>
            )}
            {settings.payment_terms && <p className="mt-2 text-neutral-600">{settings.payment_terms}</p>}
          </section>
        ) : (
          <section className="rounded-xl bg-[#FEEFE4] p-5 [print-color-adjust:exact]">
            <p className="text-neutral-500">Thanks for choosing</p>
            <p className="text-2xl font-black italic">{name}</p>
            <p className="mt-1 text-xs text-neutral-500">Keep this invoice for your service history.</p>
          </section>
        )}
        {inv.status !== "draft" && (
          <section className="flex items-center gap-3 rounded-xl border border-neutral-300 p-3">
            <QrCode value={publicUrl} size={96} />
            <div className="w-20">
              <p className="font-bold leading-tight">Save this invoice</p>
              <p className="mt-1 text-[11px] leading-tight text-neutral-500">Scan to download the PDF</p>
            </div>
          </section>
        )}
      </div>

      {owing && <p className="mt-6 text-center font-black text-[#F56404] italic">Thank you for your business — {name}</p>}
      {terms && (
        <section className="mt-6">
          <p className="mb-1 text-[9px] font-bold tracking-[0.14em] text-neutral-500 uppercase">Terms</p>
          <p className="text-[10px] whitespace-pre-line text-neutral-500">{terms}</p>
        </section>
      )}
      <div className="min-h-8 flex-1" />
      <footer className="-mx-[14mm] -mb-[14mm] flex items-center justify-between gap-4 border-t-[3px] border-[#F56404] bg-[#141414] px-[14mm] py-3 text-[10px] text-neutral-400 [print-color-adjust:exact] print:mx-0 print:mb-0 print:rounded-xl print:px-6">
        <span>
          <span className="font-bold text-white">{name}</span>
          {[settings.address_line1, settings.town, settings.postcode].filter(Boolean).length > 0 && ` · ${[settings.address_line1, settings.town, settings.postcode].filter(Boolean).join(", ")}`}
          {settings.phone && ` · ${settings.phone}`}
        </span>
        <span>{[footer, settings.company_number && `Company no. ${settings.company_number}`, settings.vat_registered && settings.vat_number && `VAT ${settings.vat_number}`].filter(Boolean).join(" · ")}</span>
      </footer>
    </Paper>
  );
}
