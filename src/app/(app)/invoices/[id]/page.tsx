import type { Metadata } from "next";
import { publicInvoiceUrl } from "@/lib/hosts";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BanIcon, ClipboardListIcon, DownloadIcon, FileTextIcon, PrinterIcon, QrCodeIcon } from "lucide-react";
import { PageHeader } from "@/components/shell/page-header";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Plate } from "@/components/brand/plate";
import { DocumentLinesTable } from "@/components/print/document-lines";
import { DocumentEditor, type CatalogItem, type StockPart } from "@/components/records/document-editor";
import { InvoiceStatusBadge } from "@/components/records/invoice-status";
import { QrCode } from "@/components/records/qr-code";
import { CountUp } from "@/components/motion/count-up";
import { requireStaff } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { getSettings } from "@/lib/settings";
import { loadInvoice, successfulPayments } from "@/lib/invoices";
import { env } from "@/lib/env";
import { formatPence } from "@/lib/money";
import { formatDate, formatDateTime, PAYMENT_METHOD_LABELS } from "@/lib/records";
import { cn } from "@/lib/utils";
import { issueInvoiceAction, saveInvoiceAction } from "../actions";
import { PaymentPanel, VoidInvoiceButton } from "./payment-panel";
import { RefundButton } from "./refund-button";
import type { CardSetup } from "./card-payment";

export const metadata: Metadata = { title: "Invoice" };

export default function InvoicePage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<Skeleton className="h-96 rounded-2xl" />}>
      <InvoiceDetail params={params} />
    </Suspense>
  );
}

async function InvoiceDetail({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireStaff();
  const { id } = await params;
  const [loaded, settings] = await Promise.all([loadInvoice(id), getSettings()]);
  if (!loaded) notFound();
  const { invoice: inv, lines, payments, refunds } = loaded;
  const isAdmin = me.role === "admin";
  const pendingCard = payments.find((p) => p.status === "pending" && p.method === "card_sumup") ?? null;
  const card: CardSetup = {
    ready: env.sumup.configured && !!settings.sumup_merchant_code && !!settings.sumup_reader_id,
    problem: !env.sumup.configured
      ? "The SumUp keys aren't set on the server yet."
      : !settings.sumup_merchant_code
        ? "The SumUp merchant code isn't saved in Settings."
        : !settings.sumup_reader_id
          ? "No Solo is paired yet. Pair it in Settings → Card reader."
          : null,
    sandbox: settings.sumup_sandbox_mode,
    readerName: settings.sumup_reader_name,
  };
  const failedCard = payments.filter((p) => p.method === "card_sumup" && (p.status === "failed" || p.status === "cancelled")).slice(-3);
  const draft = inv.status === "draft";
  const paid = inv.status === "paid";
  const isVoid = inv.status === "void";
  const owing = inv.status === "issued" || inv.status === "part_paid";
  const received = successfulPayments(payments);
  const number = inv.invoice_number ?? "Draft invoice";

  let catalog: CatalogItem[] = [];
  let stock: StockPart[] = [];
  if (draft) {
    const supabase = await createClient();
    const { data } = await supabase
      .from("catalog_items")
      .select("id, name, type, description, part_number, quantity, unit_price_pence, vat_rate_bp")
      .eq("active", true)
      .order("sort_order")
      .order("name");
    catalog = (data ?? []) as CatalogItem[];
    const { data: parts } = await supabase
      .from("parts")
      .select("id, name, part_number, sell_pence, vat_rate_bp, qty_in_stock")
      .eq("active", true)
      .order("name")
      .limit(500);
    stock = (parts ?? []) as StockPart[];
  }

  const publicUrl = publicInvoiceUrl(inv.public_token);

  return (
    <div className="animate-rise">
      <PageHeader
        eyebrow={inv.job ? `Invoice · ${inv.job.job_number}` : "Invoice"}
        title={number}
        description={
          <span className="flex flex-wrap items-center gap-3">
            {inv.vehicle && <Plate reg={inv.vehicle.reg} size="sm" />}
            <span>{inv.customer_name}</span>
            <InvoiceStatusBadge status={inv.status} total={inv.total_pence} balance={inv.balance_due_pence} size="lg" />
            {inv.issue_date && <span>Issued {formatDate(inv.issue_date)}</span>}
          </span>
        }
        actions={
          <>
            {inv.job && (
              <Button asChild variant="ghost" size="lg">
                <Link href={`/jobs/${inv.job.id}`}>
                  <ClipboardListIcon /> Job card
                </Link>
              </Button>
            )}
            {!draft && (
              <>
                <Button asChild variant="outline" size="lg">
                  <Link href={`/invoices/${inv.id}/print`} target="_blank">
                    <PrinterIcon /> Print
                  </Link>
                </Button>
                <Button asChild variant="outline" size="lg">
                  <a href={`/invoices/${inv.id}/pdf?download=1`}>
                    <DownloadIcon /> PDF
                  </a>
                </Button>
              </>
            )}
          </>
        }
      />

      {draft ? (
        <>
          <p className="mb-4 rounded-xl border border-primary/30 bg-primary/8 px-4 py-3 text-sm">
            <strong>Check the final price.</strong> These lines came from the approved estimate (if there was one). Add anything extra that came up, then issue the invoice to take payment.
          </p>
          <DocumentEditor
            kind="invoice"
            saveAction={saveInvoiceAction}
            issueAction={issueInvoiceAction}
            estimateId={inv.id}
            initialLines={lines}
            initialNotes={inv.notes ?? ""}
            catalog={catalog}
            stock={stock}
            labourRatePence={settings.labour_rate_pence}
            vatRegistered={settings.vat_registered}
            vatRateBp={settings.default_vat_rate_bp}
          />
        </>
      ) : (
        <div className="grid gap-6 xl:grid-cols-[1fr_24rem]">
          <section className="relative overflow-hidden rounded-2xl bg-white p-6 text-[14px] text-neutral-900 shadow-2xl sm:p-8">
            {(paid || isVoid) && (
              <span
                aria-hidden
                className={cn(
                  "animate-stamp pointer-events-none absolute top-6 right-6 rounded-lg border-4 px-4 py-1 font-display text-4xl font-black tracking-widest uppercase",
                  paid ? "border-emerald-600 text-emerald-600" : "border-red-600 text-red-600",
                )}
              >
                {paid ? "Paid" : "Void"}
              </span>
            )}
            <div className="mb-6 grid gap-1 text-neutral-700 sm:grid-cols-2">
              <div>
                <p className="text-[10px] font-bold tracking-[0.14em] text-neutral-500 uppercase">Bill to</p>
                <p className="font-semibold text-neutral-900">{inv.customer_name}</p>
                {inv.customer_phone && <p>{inv.customer_phone}</p>}
              </div>
              <div>
                <p className="text-[10px] font-bold tracking-[0.14em] text-neutral-500 uppercase">Vehicle</p>
                <p className="font-semibold text-neutral-900">{inv.vehicle_make_model ?? inv.vehicle_reg}</p>
                {inv.job?.fault_description && <p className="line-clamp-2">{inv.job.fault_description}</p>}
              </div>
            </div>
            <DocumentLinesTable lines={lines} vatRegistered={Boolean(inv.business_snapshot?.vat_registered ?? settings.vat_registered)} discountPence={inv.discount_pence} />
            {inv.notes && <p className="mt-6 border-t border-neutral-200 pt-4 whitespace-pre-line text-neutral-700">{inv.notes}</p>}
            {(received.length > 0 || failedCard.length > 0) && (
              <ul className="mt-6 grid gap-1.5 border-t border-neutral-200 pt-4 text-sm">
                {received.map((p) => {
                  const refundable = p.amount_pence - p.refunded_pence;
                  return (
                    <li key={p.id} className="grid gap-0.5">
                      <div className="flex items-center justify-between gap-2 text-emerald-700">
                        <span>
                          Paid by {PAYMENT_METHOD_LABELS[p.method].toLowerCase()}
                          {p.card_type && ` · ${p.card_type}${p.last_4 ? ` •••• ${p.last_4}` : ""}`}
                          {p.manual_reference && ` · ref ${p.manual_reference}`} · {formatDateTime(p.paid_at)}
                          {p.cash_tendered_pence !== null && p.cash_tendered_pence > p.amount_pence && (
                            <span className="text-neutral-500"> · {formatPence(p.cash_tendered_pence)} given, {formatPence(p.cash_tendered_pence - p.amount_pence)} change</span>
                          )}
                        </span>
                        <span className="flex items-center gap-1 tabular-nums">
                          {isAdmin && refundable > 0 && !isVoid && <RefundButton paymentId={p.id} refundable={refundable} method={p.method} />}
                          −{formatPence(p.amount_pence)}
                        </span>
                      </div>
                      {refunds
                        .filter((r) => r.payment_id === p.id)
                        .map((r) => (
                          <div key={r.id} className={cn("flex justify-between pl-4 text-xs", r.status === "failed" ? "text-neutral-400 line-through" : "text-red-600")}>
                            <span>
                              {r.status === "pending" ? "Refund in progress" : r.status === "failed" ? "Refund failed" : "Refunded"} · {r.reason} · {formatDateTime(r.created_at)}
                            </span>
                            <span className="tabular-nums">+{formatPence(r.amount_pence)}</span>
                          </div>
                        ))}
                    </li>
                  );
                })}
                {failedCard.map((p) => (
                  <li key={p.id} className="flex justify-between text-xs text-neutral-400">
                    <span>
                      Card {p.status === "cancelled" ? "cancelled" : "declined"} · {formatDateTime(p.created_at)}
                      {p.failure_reason && ` · ${p.failure_reason}`}
                    </span>
                    <span className="tabular-nums line-through">{formatPence(p.amount_pence)}</span>
                  </li>
                ))}
                {inv.refunded_pence > 0 && (
                  <li className="mt-1 flex justify-between border-t border-neutral-200 pt-2 font-semibold text-red-600">
                    <span>Refunded in total</span>
                    <span className="tabular-nums">{formatPence(inv.refunded_pence)}</span>
                  </li>
                )}
              </ul>
            )}
          </section>

          <aside className="grid content-start gap-4 xl:sticky xl:top-28 xl:self-start">
            {owing && (
              <div className="animate-rise rounded-2xl border bg-card p-6 hairline-top">
                <p className="text-sm text-muted-foreground">{inv.status === "part_paid" ? "Left to pay" : "To pay"}</p>
                <p className="font-display text-5xl font-extrabold tabular-nums text-primary">
                  <CountUp value={inv.balance_due_pence} money />
                </p>
                {inv.status === "part_paid" && <p className="text-sm text-muted-foreground">of {formatPence(inv.total_pence)}</p>}
                <div className="mt-5">
                  <PaymentPanel invoiceId={inv.id} number={number} balance={inv.balance_due_pence} card={card} isAdmin={isAdmin} pendingCard={pendingCard ? { id: pendingCard.id, amount: pendingCard.amount_pence, createdAt: pendingCard.created_at } : null} />
                </div>
              </div>
            )}

            {inv.status === "refunded" && (
              <div className="animate-rise rounded-2xl border border-destructive/30 bg-destructive/5 p-6 text-center">
                <p className="text-sm font-semibold text-destructive">Refunded</p>
                <p className="font-display text-4xl font-extrabold tabular-nums">{formatPence(inv.refunded_pence)}</p>
                <p className="mt-1 text-sm text-muted-foreground">All money taken on this invoice has been refunded. You can void it now.</p>
              </div>
            )}

            {paid && (
              <div className="animate-rise rounded-2xl border border-success/30 bg-success/5 p-6 text-center">
                <p className="text-sm font-semibold text-success">Paid in full {inv.paid_at && `· ${formatDateTime(inv.paid_at)}`}</p>
                <p className="font-display text-4xl font-extrabold tabular-nums">{formatPence(inv.total_pence)}</p>
              </div>
            )}

            {!isVoid && (
              <div className="animate-rise rounded-2xl border bg-card p-6 text-center [animation-delay:120ms]">
                <p className="flex items-center justify-center gap-2 font-semibold">
                  <QrCodeIcon className="size-5 text-primary" /> Customer&apos;s copy
                </p>
                <p className="mt-1 text-sm text-muted-foreground">Ask them to scan this with their phone camera to download the invoice.</p>
                <div className="qr-glow mx-auto mt-4 w-fit rounded-2xl bg-white p-3">
                  <QrCode value={publicUrl} size={200} />
                </div>
                <div className="mt-4 grid grid-cols-2 gap-2">
                  <Button asChild variant="outline">
                    <a href={`/invoices/${inv.id}/pdf`} target="_blank" rel="noopener">
                      <FileTextIcon /> Open PDF
                    </a>
                  </Button>
                  <Button asChild variant="outline">
                    <Link href={`/invoices/${inv.id}/print`} target="_blank">
                      <PrinterIcon /> Print
                    </Link>
                  </Button>
                </div>
              </div>
            )}

            {isVoid && (
              <div className="rounded-2xl border border-destructive/40 bg-destructive/10 p-6">
                <p className="flex items-center gap-2 font-semibold text-destructive">
                  <BanIcon className="size-5" /> Voided {formatDateTime(inv.voided_at)}
                </p>
                {inv.void_reason && <p className="mt-2 text-sm text-muted-foreground">{inv.void_reason}</p>}
              </div>
            )}

            {((inv.status === "issued" && received.length === 0) || (inv.status === "refunded" && inv.refunded_pence >= inv.amount_paid_pence)) && !pendingCard && (
              <div className="flex justify-center">
                <VoidInvoiceButton invoiceId={inv.id} number={number} />
              </div>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}
