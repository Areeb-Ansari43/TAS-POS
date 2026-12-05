import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AlertTriangleIcon, BoxesIcon, ChevronRightIcon, MapPinIcon, PackageIcon, PackagePlusIcon, PoundSterlingIcon, SearchIcon } from "lucide-react";
import { PageHeader } from "@/components/shell/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/records/empty-state";
import { CountUp } from "@/components/motion/count-up";
import { requireStaff } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { formatPence } from "@/lib/money";
import { formatQty, stockLevel, type Part } from "@/lib/records";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Stock" };

type SP = { q?: string; show?: string };

export default function StockPage({ searchParams }: { searchParams: Promise<SP> }) {
  return (
    <div className="animate-rise">
      <PageHeader
        eyebrow="Workshop"
        title="Parts stock"
        description="What's on the shelf. Parts come off stock when an invoice is issued and go back if it's voided."
        actions={
          <Button asChild size="lg">
            <Link href="/stock/new">
              <PackagePlusIcon /> Add part
            </Link>
          </Button>
        }
      />
      <Suspense fallback={<Skeleton className="h-[60vh] rounded-2xl" />}>
        <StockList searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

const LEVEL_STYLE = {
  out: "bg-destructive/15 text-destructive",
  low: "bg-warning/15 text-warning",
  ok: "bg-success/12 text-success",
} as const;

async function StockList({ searchParams }: { searchParams: Promise<SP> }) {
  await requireStaff();
  const sp = await searchParams;
  const q = (sp.q ?? "").trim().slice(0, 80);
  const show = sp.show === "low" ? "low" : "all";
  const supabase = await createClient();
  const { data, error } = await supabase.from("parts").select("*").eq("active", true).order("name").limit(500);
  const all = (data ?? []) as Part[];
  const lowCount = all.filter((p) => stockLevel(p) !== "ok").length;
  const costValue = all.reduce((a, p) => a + Math.max(0, Number(p.qty_in_stock)) * (p.cost_pence ?? 0), 0);
  const sellValue = all.reduce((a, p) => a + Math.max(0, Number(p.qty_in_stock)) * p.sell_pence, 0);
  const needle = q.toLowerCase();
  const parts = all
    .filter((p) => show === "all" || stockLevel(p) !== "ok")
    .filter((p) => !needle || [p.name, p.part_number, p.supplier, p.location].some((v) => v?.toLowerCase().includes(needle)));

  return (
    <>
      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <Tile icon={BoxesIcon} label="Parts stocked" value={<CountUp value={all.length} />} />
        <Link href={show === "low" ? "/stock" : "/stock?show=low"} className="block">
          <Tile icon={AlertTriangleIcon} label={show === "low" ? "Showing low stock · show all" : "Low or out of stock"} value={<CountUp value={lowCount} />} tone={lowCount ? "warn" : undefined} />
        </Link>
        <Tile icon={PoundSterlingIcon} label={`Stock value at cost · ${formatPence(Math.round(sellValue))} to sell`} value={formatPence(Math.round(costValue))} />
      </div>

      <form className="relative mb-6 max-w-xl" role="search">
        {show === "low" && <input type="hidden" name="show" value="low" />}
        <SearchIcon className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-muted-foreground" />
        <Input name="q" defaultValue={q} placeholder="Search name, part number, supplier or shelf" className="h-12 pl-11 text-base" aria-label="Search parts" />
      </form>

      {error ? (
        <EmptyState icon={PackageIcon} title="Couldn't load the stock" description="Refresh the page. If it keeps happening, the database may be missing an update." />
      ) : !parts.length ? (
        <EmptyState
          icon={PackageIcon}
          title={q || show === "low" ? "Nothing here" : "No parts yet"}
          description={q ? `Nothing matches “${q}”.` : show === "low" ? "Nothing is running low. Nice." : "Add the parts you keep on the shelf: pads, filters, oil, bulbs."}
          action={
            <Button asChild>
              <Link href="/stock/new">
                <PackagePlusIcon /> Add part
              </Link>
            </Button>
          }
        />
      ) : (
        <ul className="grid gap-2">
          {parts.map((p, i) => {
            const level = stockLevel(p);
            return (
              <li key={p.id} className="animate-rise" style={{ animationDelay: `${Math.min(i, 12) * 25}ms` }}>
                <Link
                  href={`/stock/${p.id}`}
                  className="flex min-h-16 items-center gap-4 rounded-xl border bg-card px-4 py-3 transition-colors hover:border-ink/15 hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
                >
                  <span className={cn("grid h-12 min-w-14 shrink-0 place-items-center rounded-xl px-2 font-display text-xl font-extrabold tabular-nums", LEVEL_STYLE[level])}>
                    {formatQty(p.qty_in_stock)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{p.name}</p>
                    <p className="flex flex-wrap gap-x-3 text-sm text-muted-foreground">
                      {p.part_number && <span className="font-mono">{p.part_number}</span>}
                      {p.location && (
                        <span className="inline-flex items-center gap-1">
                          <MapPinIcon className="size-3.5" /> {p.location}
                        </span>
                      )}
                      {p.supplier && <span>{p.supplier}</span>}
                    </p>
                  </div>
                  {level !== "ok" && (
                    <span className={cn("hidden rounded-full px-2.5 py-0.5 text-xs font-bold sm:inline", LEVEL_STYLE[level])}>{level === "out" ? "Out of stock" : "Low"}</span>
                  )}
                  <span className="shrink-0 text-right font-semibold tabular-nums">{formatPence(p.sell_pence)}</span>
                  <ChevronRightIcon className="size-5 shrink-0 text-muted-foreground" />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

function Tile({ icon: Icon, label, value, tone }: { icon: React.ComponentType<{ className?: string }>; label: string; value: React.ReactNode; tone?: "warn" }) {
  return (
    <div className={cn("h-full rounded-2xl border bg-card p-5 hairline-top transition-colors", tone === "warn" && "border-warning/40 bg-warning/8")}>
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <Icon className={cn("size-4", tone === "warn" ? "text-warning" : "text-primary")} /> {label}
      </p>
      <p className="mt-2 font-display text-3xl font-extrabold tabular-nums">{value}</p>
    </div>
  );
}
