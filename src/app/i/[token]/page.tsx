import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { DownloadIcon, PhoneIcon, MailIcon, CheckCircle2Icon } from "lucide-react";
import { loadInvoiceByToken, successfulPayments } from "@/lib/invoices";
import { mainSiteUrl, publicInvoicePdfUrl } from "@/lib/hosts";
import { logoUrl, type BusinessSettings } from "@/lib/settings";
import { formatPence, bpToPercent } from "@/lib/money";
import { formatReg } from "@/lib/reg";
import { formatDate, formatMileage, PAYMENT_METHOD_LABELS } from "@/lib/records";
import { documentTotals, LINE_TYPE_LABELS } from "@/lib/vat";

export const metadata: Metadata = {
  title: { absolute: "Your invoice" },
  robots: { index: false, follow: false, nocache: true },
  referrer: "no-referrer",
};

/**
 * The customer's copy, opened from the QR code or a link. No sign-in: the link
 * carries a random 122-bit token and only works for issued invoices. Everything
 * shown comes from the snapshot taken when the invoice was issued.
 */
export default async function PublicInvoicePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const loaded = await loadInvoiceByToken(token).catch(() => null);
  if (!loaded) redirect(mainSiteUrl());

  const { invoice: inv, lines, payments } = loaded;
  const biz = (inv.business_snapshot ?? {}) as Partial<BusinessSettings> & { footer?: string | null };
  const name = biz.trading_name ?? biz.business_name ?? "The Auto Surgeon";
  const logo = logoUrl(biz.logo_path ?? null);
  const owing = inv.balance_due_pence > 0 && inv.status !== "void" && inv.status !== "refunded";
  const received = successfulPayments(payments);
  const refunds = loaded.refunds.filter((r) => r.status === "successful");
  const totals = documentTotals(
    lines.map((l) => ({ quantity: Number(l.quantity), unit_price_pence: l.unit_price_pence, vat_rate_bp: l.vat_rate_bp })),
    inv.discount_pence,
  );
  const vat = Boolean(biz.vat_registered);
  const address = [biz.address_line1, biz.address_line2, biz.town, biz.postcode].filter(Boolean).join(", ");
  const bank = owing
    ? ([
        ["Account name", biz.bank_account_name],
        ["Sort code", biz.bank_sort_code],
        ["Account number", biz.bank_account_number],
        ["Reference", inv.invoice_number],
      ].filter(([, v]) => v) as [string, string][])
    : [];

  const hero =
    inv.status === "paid"
      ? { label: "Paid in full", amount: inv.total_pence, note: inv.paid_at ? `on ${formatDate(inv.paid_at)} · thank you!` : "Thank you!", tone: "bg-emerald-600" }
      : inv.status === "void"
        ? { label: "This invoice was cancelled", amount: inv.total_pence, note: "Nothing to pay on this invoice.", tone: "bg-neutral-600" }
        : inv.status === "refunded"
          ? { label: "Refunded", amount: inv.refunded_pence, note: "This invoice has been refunded.", tone: "bg-neutral-600" }
          : { label: "Amount due", amount: inv.balance_due_pence, note: inv.due_date ? `by ${formatDate(inv.due_date)}` : "on receipt", tone: "bg-[#F56404]" };

  return (
    <div className="min-h-dvh bg-neutral-100 text-neutral-900 [color-scheme:light]">
      <header className="border-b-4 border-[#F56404] bg-[#141414] text-white">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-4 px-5 py-5">
          {logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logo} alt={name} className="h-12 w-auto max-w-[60%] object-contain object-left" />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img src="/brand/logo.png" alt={name} className="h-12 w-auto max-w-[60%] object-contain object-left" />
          )}
          <div className="text-right">
            <p className="font-display text-2xl leading-none font-black tracking-tight uppercase italic">Invoice</p>
            <p className="mt-1 font-mono text-sm font-bold text-[#F56404]">{inv.invoice_number}</p>
          </div>
        </div>
      </header>

      <main className="mx-auto grid max-w-2xl gap-4 px-4 py-5 sm:px-5">
        <section className={`rounded-2xl px-6 py-5 text-white shadow-lg ${hero.tone}`}>
          <p className="text-xs font-bold tracking-[0.14em] uppercase opacity-90">{hero.label}</p>
          <p className="mt-1 font-display text-5xl font-black tabular-nums">{formatPence(hero.amount)}</p>
          <p className="mt-1 text-sm font-semibold opacity-90">{hero.note}</p>
        </section>

        <div className="grid gap-2 sm:grid-cols-2">
          <a
            href={`${publicInvoicePdfUrl(token)}?download=1`}
            className="flex h-12 items-center justify-center gap-2 rounded-xl bg-[#141414] font-semibold text-white shadow-sm transition hover:bg-black focus-visible:ring-4 focus-visible:ring-[#F56404]/40 focus-visible:outline-none"
          >
            <DownloadIcon className="size-5" /> Download PDF
          </a>
          {biz.phone ? (
            <a
              href={`tel:${biz.phone.replace(/[^\d+]/g, "")}`}
              className="flex h-12 items-center justify-center gap-2 rounded-xl border border-neutral-300 bg-white font-semibold shadow-sm transition hover:border-neutral-400 focus-visible:ring-4 focus-visible:ring-[#F56404]/40 focus-visible:outline-none"
            >
              <PhoneIcon className="size-5 text-[#F56404]" /> Call {biz.phone}
            </a>
          ) : biz.email ? (
            <a
              href={`mailto:${biz.email}`}
              className="flex h-12 items-center justify-center gap-2 rounded-xl border border-neutral-300 bg-white font-semibold shadow-sm transition hover:border-neutral-400"
            >
              <MailIcon className="size-5 text-[#F56404]" /> Email us
            </a>
          ) : null}
        </div>

        {bank.length > 1 && (
          <Card title="How to pay">
            <dl className="grid grid-cols-[8.5rem_1fr] gap-y-1.5">
              {bank.map(([k, v]) => (
                <div key={k} className="contents">
                  <dt className="text-neutral-500">{k}</dt>
                  <dd className="font-mono font-bold select-all">{v}</dd>
                </div>
              ))}
            </dl>
            {biz.payment_terms && <p className="mt-3 text-sm text-neutral-600">{biz.payment_terms}</p>}
          </Card>
        )}

        <Card>
          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <Label>Vehicle</Label>
              <span className="inline-flex items-stretch overflow-hidden rounded-[4px] border-2 border-black bg-[#F7C600] font-display text-lg font-bold tracking-wide text-black">
                <span className="grid w-3.5 place-items-center bg-[#0040A6] text-[6px] font-bold text-white">UK</span>
                <span className="px-2 py-0.5">{formatReg(inv.vehicle_reg)}</span>
              </span>
              <p className="mt-1.5 font-semibold">{inv.vehicle_make_model ?? [inv.vehicle?.make, inv.vehicle?.model].filter(Boolean).join(" ")}</p>
              {inv.mileage !== null && <p className="text-sm text-neutral-600">Mileage {formatMileage(inv.mileage)}</p>}
            </div>
            <div>
              <Label>Billed to</Label>
              <p className="font-semibold">{inv.customer_name}</p>
              <dl className="mt-2 grid grid-cols-[5rem_1fr] gap-y-0.5 text-sm">
                <dt className="text-neutral-500">Issued</dt>
                <dd>{formatDate(inv.issue_date)}</dd>
                {inv.job && (
                  <>
                    <dt className="text-neutral-500">Job</dt>
                    <dd>{inv.job.job_number}</dd>
                  </>
                )}
              </dl>
            </div>
          </div>
        </Card>

        <Card title="What we did">
          <ul className="divide-y divide-neutral-200">
            {lines.map((l, i) => (
              <li key={l.id ?? i} className="flex items-start justify-between gap-4 py-3 first:pt-0">
                <div className="min-w-0">
                  <p className="font-semibold">{l.description}</p>
                  <p className="text-sm text-neutral-500">
                    <span className="mr-1.5 rounded-full bg-[#FEEFE4] px-2 py-px text-[10px] font-bold tracking-wider text-[#F56404] uppercase">{LINE_TYPE_LABELS[l.type]}</span>
                    {Number(l.quantity)}
                    {l.type === "labour" ? " hr" : ""} × {formatPence(l.unit_price_pence)}
                    {vat && (l.vat_rate_bp ? ` · VAT ${bpToPercent(l.vat_rate_bp)}%` : " · no VAT")}
                  </p>
                </div>
                <p className="font-semibold tabular-nums">{formatPence(l.line_total_pence ?? 0)}</p>
              </li>
            ))}
          </ul>
          <dl className="mt-3 grid gap-1 border-t border-neutral-300 pt-3 text-sm tabular-nums">
            <Row k="Subtotal" v={formatPence(totals.subtotal)} />
            {vat && totals.vatByRate.map((v) => <Row key={v.rateBp} k={v.rateBp ? `VAT ${bpToPercent(v.rateBp)}%` : "No VAT"} v={formatPence(v.vat)} muted />)}
            {inv.discount_pence > 0 && <Row k="Discount" v={`−${formatPence(inv.discount_pence)}`} />}
            <div className="mt-1 flex justify-between border-t-2 border-neutral-900 pt-2 text-lg font-black">
              <dt>Total</dt>
              <dd>{formatPence(inv.total_pence)}</dd>
            </div>
            {received.map((p) => (
              <Row
                key={p.id}
                k={`Paid · ${PAYMENT_METHOD_LABELS[p.method]}${p.paid_at ? ` · ${formatDate(p.paid_at)}` : ""}`}
                v={`−${formatPence(p.amount_pence)}`}
                tone="text-emerald-700"
              />
            ))}
            {refunds.map((r) => (
              <Row key={r.id} k={`Refund · ${formatDate(r.created_at)}`} v={formatPence(r.amount_pence)} tone="text-red-700" />
            ))}
            {inv.status !== "void" && (
              <div className="mt-1 flex justify-between font-bold">
                <dt>{owing ? "Left to pay" : "Balance"}</dt>
                <dd className={owing ? "text-[#F56404]" : "text-emerald-700"}>
                  {owing ? formatPence(inv.balance_due_pence) : (
                    <span className="inline-flex items-center gap-1">
                      <CheckCircle2Icon className="size-4" /> {formatPence(0)}
                    </span>
                  )}
                </dd>
              </div>
            )}
          </dl>
        </Card>

        {inv.notes && (
          <Card title="Notes">
            <p className="whitespace-pre-line text-neutral-700">{inv.notes}</p>
          </Card>
        )}

        {biz.terms_and_conditions && (
          <Card title="Terms">
            <p className="text-xs whitespace-pre-line text-neutral-600">{biz.terms_and_conditions}</p>
          </Card>
        )}

        <footer className="px-1 pt-2 pb-8 text-center text-xs text-neutral-500">
          <p className="font-bold text-neutral-800">{name}</p>
          {address && <p>{address}</p>}
          <p>{[biz.phone, biz.email].filter(Boolean).join(" · ")}</p>
          <p className="mt-1">
            {[biz.footer, biz.company_number && `Company no. ${biz.company_number}`, vat && biz.vat_number && `VAT ${biz.vat_number}`].filter(Boolean).join(" · ")}
          </p>
        </footer>
      </main>
    </div>
  );
}

function Card({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm">
      {title && <Label>{title}</Label>}
      {children}
    </section>
  );
}

function Label({ children }: { children: React.ReactNode }) {
  return <p className="mb-2 text-[11px] font-bold tracking-[0.14em] text-[#F56404] uppercase">{children}</p>;
}

function Row({ k, v, muted, tone }: { k: string; v: string; muted?: boolean; tone?: string }) {
  return (
    <div className={`flex justify-between gap-4 ${muted ? "text-neutral-600" : ""} ${tone ?? ""}`}>
      <dt>{k}</dt>
      <dd>{v}</dd>
    </div>
  );
}
