import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CheckCircle2Icon, ClipboardListIcon, PrinterIcon, XCircleIcon } from "lucide-react";
import { PageHeader } from "@/components/shell/page-header";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Plate } from "@/components/brand/plate";
import { DocumentLinesTable } from "@/components/print/document-lines";
import { requireStaff } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { getSettings } from "@/lib/settings";
import { loadEstimate } from "@/lib/estimates";
import { formatPence } from "@/lib/money";
import { formatDate, formatDateTime } from "@/lib/records";
import { DocumentEditor, type CatalogItem, type StockPart } from "@/components/records/document-editor";
import { issueEstimateAction, saveEstimateAction } from "../actions";
import { ApprovalPanel } from "./approval";

export const metadata: Metadata = { title: "Estimate" };

export default function EstimatePage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<Skeleton className="h-96 rounded-2xl" />}>
      <EstimateDetail params={params} />
    </Suspense>
  );
}

async function EstimateDetail({ params }: { params: Promise<{ id: string }> }) {
  await requireStaff();
  const { id } = await params;
  const [loaded, settings] = await Promise.all([loadEstimate(id), getSettings()]);
  if (!loaded) notFound();
  const { estimate: e, lines, signatureUrl } = loaded;
  const draft = e.status === "draft";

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

  const status = e.approved_at ? (
    <Badge variant="success" className="h-8 px-3 text-sm">Approved</Badge>
  ) : e.declined_at ? (
    <Badge variant="destructive" className="h-8 px-3 text-sm">Declined</Badge>
  ) : e.status === "void" ? (
    <Badge variant="outline" className="h-8 px-3 text-sm">Void</Badge>
  ) : draft ? (
    <Badge variant="secondary" className="h-8 px-3 text-sm">Draft</Badge>
  ) : (
    <Badge variant="warning" className="h-8 px-3 text-sm">Awaiting approval</Badge>
  );

  return (
    <div className="animate-rise">
      <PageHeader
        eyebrow={e.job ? `Estimate · ${e.job.job_number}` : "Estimate"}
        title={e.invoice_number ?? "Draft estimate"}
        description={
          <span className="flex flex-wrap items-center gap-3">
            {e.vehicle && <Plate reg={e.vehicle.reg} size="sm" />}
            <span>{e.customer_name}</span>
            {status}
            {e.issue_date && <span>Issued {formatDate(e.issue_date)} · valid until {formatDate(e.due_date)}</span>}
          </span>
        }
        actions={
          <>
            {e.job && (
              <Button asChild variant="ghost" size="lg">
                <Link href={`/jobs/${e.job.id}`}>
                  <ClipboardListIcon /> Job card
                </Link>
              </Button>
            )}
            {!draft && (
              <Button asChild variant="outline" size="lg">
                <Link href={`/estimates/${e.id}/print`} target="_blank">
                  <PrinterIcon /> Print
                </Link>
              </Button>
            )}
          </>
        }
      />

      {draft ? (
        <DocumentEditor
          kind="estimate"
          saveAction={saveEstimateAction}
          issueAction={issueEstimateAction}
          estimateId={e.id}
          initialLines={lines}
          initialNotes={e.notes ?? ""}
          catalog={catalog}
          stock={stock}
          labourRatePence={settings.labour_rate_pence}
          vatRegistered={settings.vat_registered}
          vatRateBp={settings.default_vat_rate_bp}
        />
      ) : (
        <div className="grid gap-6 xl:grid-cols-[1fr_22rem]">
          <section className="rounded-2xl bg-white p-6 text-[14px] text-neutral-900 shadow-2xl sm:p-8">
            <DocumentLinesTable lines={lines} vatRegistered={Boolean(e.business_snapshot?.vat_registered ?? settings.vat_registered)} />
            {e.notes && <p className="mt-6 border-t border-neutral-200 pt-4 whitespace-pre-line text-neutral-700">{e.notes}</p>}
          </section>
          <aside className="grid content-start gap-4 xl:sticky xl:top-28 xl:self-start">
            <div className="rounded-2xl border bg-card p-6 hairline-top">
              <p className="text-sm text-muted-foreground">Total</p>
              <p className="font-display text-5xl font-extrabold tabular-nums text-primary">{formatPence(e.total_pence)}</p>
              {e.approved_at ? (
                <div className="mt-5 grid gap-3">
                  <p className="flex items-center gap-2 font-semibold text-success">
                    <CheckCircle2Icon className="size-5" /> Approved by {e.approved_by_name}
                  </p>
                  <p className="text-sm text-muted-foreground">{formatDateTime(e.approved_at)}</p>
                  {signatureUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={signatureUrl} alt={`Signature of ${e.approved_by_name}`} className="rounded-lg bg-white p-2" />
                  )}
                </div>
              ) : e.declined_at ? (
                <div className="mt-5 grid gap-2">
                  <p className="flex items-center gap-2 font-semibold text-destructive">
                    <XCircleIcon className="size-5" /> Declined {formatDateTime(e.declined_at)}
                  </p>
                  {e.decline_reason && <p className="text-sm text-muted-foreground">{e.decline_reason}</p>}
                </div>
              ) : e.status === "issued" ? (
                <div className="mt-5">
                  <ApprovalPanel estimateId={e.id} number={e.invoice_number ?? ""} total={e.total_pence} customerName={e.customer_name} />
                </div>
              ) : null}
            </div>
            <p className="px-2 text-xs text-muted-foreground">Once approved, these lines are copied onto the invoice when you press Complete job on the job card.</p>
          </aside>
        </div>
      )}
    </div>
  );
}
