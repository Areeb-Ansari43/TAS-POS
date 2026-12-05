import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArrowDownLeftIcon, ArrowLeftIcon, ArrowUpRightIcon, CheckCircle2Icon, HistoryIcon, MapPinIcon } from "lucide-react";
import { PageHeader } from "@/components/shell/page-header";
import { Section } from "@/components/form/field";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { requireStaff } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { formatPence } from "@/lib/money";
import { formatDateTime, formatQty, STOCK_REASON_LABELS, stockLevel, type Part, type StockMovement } from "@/lib/records";
import { cn } from "@/lib/utils";
import { PartForm } from "../part-form";
import { StockAdjust } from "../stock-adjust";

export const metadata: Metadata = { title: "Part" };

type Params = { params: Promise<{ id: string }>; searchParams: Promise<{ created?: string }> };

export default function PartPage(props: Params) {
  return (
    <Suspense fallback={<Skeleton className="h-[70vh] rounded-2xl" />}>
      <PartDetail {...props} />
    </Suspense>
  );
}

const since = (days: number) => Date.now() - days * 86_400_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function PartDetail({ params, searchParams }: Params) {
  await requireStaff();
  const [{ id }, { created }] = await Promise.all([params, searchParams]);
  if (!UUID.test(id)) notFound();
  const supabase = await createClient();
  const [{ data: part }, { data: moves }, { data: staff }] = await Promise.all([
    supabase.from("parts").select("*").eq("id", id).maybeSingle(),
    supabase.from("stock_movements").select("*, invoice:invoices(id, invoice_number)").eq("part_id", id).order("created_at", { ascending: false }).limit(200),
    supabase.from("staff_profiles").select("id, name"),
  ]);
  if (!part) notFound();
  const p = part as Part;
  const history = (moves ?? []) as (StockMovement & { invoice: { id: string; invoice_number: string | null } | null })[];
  const names = new Map((staff ?? []).map((s) => [s.id as string, s.name as string]));
  const level = stockLevel(p);
  const sold30 = history
    .filter((m) => m.reason === "sold" && Date.parse(m.created_at) >= since(30))
    .reduce((a, m) => a - Number(m.change), 0);

  return (
    <div className="animate-rise">
      <Button asChild variant="ghost" size="sm" className="mb-3 -ml-2">
        <Link href="/stock">
          <ArrowLeftIcon /> All stock
        </Link>
      </Button>
      <PageHeader
        eyebrow={p.part_number ?? "Part"}
        title={p.name}
        description={[p.location && `Shelf ${p.location}`, p.supplier && `From ${p.supplier}`, !p.active && "No longer stocked"].filter(Boolean).join(" · ") || undefined}
      />
      {created && (
        <Alert variant="success" className="mb-6 animate-pop">
          <CheckCircle2Icon />
          <AlertTitle>Part added</AlertTitle>
          <AlertDescription>Add it to invoices with “From stock”, or type its part number on a part line.</AlertDescription>
        </Alert>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_1fr]">
        <div className="grid content-start gap-6">
          <section
            className={cn(
              "flex flex-wrap items-center gap-6 rounded-3xl border p-6 hairline-top",
              level === "out" ? "border-destructive/40 bg-destructive/8" : level === "low" ? "border-warning/40 bg-warning/8" : "bg-card",
            )}
          >
            <div>
              <p className="text-xs font-bold tracking-[0.18em] text-muted-foreground uppercase">In stock</p>
              <p className="animate-pop font-display text-6xl font-extrabold tabular-nums">{formatQty(p.qty_in_stock)}</p>
            </div>
            <div className="grid flex-1 gap-1 text-sm">
              <p className={cn("font-semibold", level === "out" ? "text-destructive" : level === "low" ? "text-warning" : "text-success")}>
                {level === "out" ? "Out of stock: reorder" : level === "low" ? `Running low (warns at ${formatQty(p.low_stock_at)})` : "Plenty in stock"}
              </p>
              <p className="text-muted-foreground">Used in the last 30 days: {formatQty(sold30)}</p>
              <p className="text-muted-foreground">
                Sells for {formatPence(p.sell_pence)}
                {p.cost_pence !== null && ` · costs ${formatPence(p.cost_pence)}`}
              </p>
              {p.location && (
                <p className="inline-flex items-center gap-1 text-muted-foreground">
                  <MapPinIcon className="size-3.5" /> {p.location}
                </p>
              )}
            </div>
          </section>
          <Section title="Update stock" description="Every change is kept in the history.">
            <StockAdjust partId={p.id} current={Number(p.qty_in_stock)} />
          </Section>
          <Section title="Part details">
            <PartForm part={p} />
          </Section>
        </div>

        <Section title="History" description="Newest first. Invoices take stock off when they're issued.">
          {!history.length ? (
            <p className="flex items-center gap-2 rounded-xl border border-dashed p-6 text-sm text-muted-foreground">
              <HistoryIcon className="size-4" /> No stock changes yet.
            </p>
          ) : (
            <ol className="grid gap-2">
              {history.map((m, i) => {
                const up = Number(m.change) > 0;
                return (
                  <li key={m.id} className="animate-rise flex items-center gap-3 rounded-xl border bg-shade/20 p-3" style={{ animationDelay: `${Math.min(i, 12) * 25}ms` }}>
                    <span className={cn("grid size-9 shrink-0 place-items-center rounded-lg", up ? "bg-success/15 text-success" : "bg-primary/15 text-primary")}>
                      {up ? <ArrowDownLeftIcon className="size-4" /> : <ArrowUpRightIcon className="size-4" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold">
                        {STOCK_REASON_LABELS[m.reason]}
                        {m.invoice?.invoice_number && (
                          <>
                            {" "}
                            <Link href={`/invoices/${m.invoice.id}`} className="font-mono text-primary hover:underline">
                              {m.invoice.invoice_number}
                            </Link>
                          </>
                        )}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        {[formatDateTime(m.created_at), m.created_by && names.get(m.created_by), m.reason !== "sold" && m.reason !== "returned" && m.note].filter(Boolean).join(" · ")}
                      </p>
                    </div>
                    <div className="text-right tabular-nums">
                      <p className={cn("font-bold", up ? "text-success" : "text-foreground")}>
                        {up ? "+" : "−"}
                        {formatQty(Math.abs(Number(m.change)))}
                      </p>
                      {m.qty_after !== null && <p className="text-xs text-muted-foreground">left {formatQty(m.qty_after)}</p>}
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </Section>
      </div>
    </div>
  );
}
