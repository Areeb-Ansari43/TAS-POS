import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { CarFrontIcon, ChevronRightIcon, ClipboardPlusIcon, SearchXIcon } from "lucide-react";
import { PageHeader } from "@/components/shell/page-header";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Plate } from "@/components/brand/plate";
import { VehicleStatusChips } from "@/components/records/vehicle-status";
import { EmptyState } from "@/components/records/empty-state";
import { requireStaff } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { formatReg, normaliseReg } from "@/lib/reg";
import { vehicleTitle, type Vehicle } from "@/lib/records";

export const metadata: Metadata = { title: "Vehicles" };

export default async function VehiclesPage({ searchParams }: { searchParams: Promise<{ reg?: string }> }) {
  // An exact match goes straight to the vehicle, before any of this page streams.
  const reg = normaliseReg((await searchParams).reg ?? "").slice(0, 10);
  if (reg) {
    await requireStaff();
    const supabase = await createClient();
    const { data: exact } = await supabase.from("vehicles").select("id").eq("reg", reg).maybeSingle();
    if (exact) redirect(`/vehicles/${exact.id}`);
  }
  return (
    <div className="animate-rise">
      <PageHeader
        eyebrow="Records"
        title="Vehicles"
        description={
          <>
            Search any reg from the yellow plate at the top. Press <kbd className="rounded border border-white/15 bg-white/5 px-1.5 font-mono text-xs">/</kbd> to jump there.
          </>
        }
        actions={
          <Button asChild size="lg">
            <Link href="/jobs/new">
              <ClipboardPlusIcon /> New job card
            </Link>
          </Button>
        }
      />
      <Suspense fallback={<Skeleton className="h-96 rounded-2xl" />}>
        <Results searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

type Row = Vehicle & { customer: { id: string; name: string } | null };

async function Results({ searchParams }: { searchParams: Promise<{ reg?: string }> }) {
  await requireStaff();
  const reg = normaliseReg((await searchParams).reg ?? "").slice(0, 10);
  const supabase = await createClient();
  const select = "*, customer:customers(id, name)";


  const { data } = reg
    ? await supabase.from("vehicles").select(select).like("reg", `%${reg}%`).order("reg").limit(30)
    : await supabase.from("vehicles").select(select).order("updated_at", { ascending: false }).limit(30);
  const vehicles = (data ?? []) as Row[];

  return (
    <>
      {reg && (
        <div className="mb-6 flex flex-wrap items-center gap-4 rounded-2xl border bg-card p-5 hairline-top">
          <Plate reg={reg} size="lg" />
          <div className="min-w-0 flex-1">
            <p className="font-semibold">{vehicles.length ? `No exact match for ${formatReg(reg)}` : `${formatReg(reg)} isn't on record yet`}</p>
            <p className="text-sm text-muted-foreground">
              {vehicles.length ? "Similar registrations are below." : "Start a job card and the vehicle is added (with DVLA details once lookups are set up)."}
            </p>
          </div>
          <Button asChild size="lg">
            <Link href={`/jobs/new?reg=${reg}`}>
              <ClipboardPlusIcon /> Start a job for {formatReg(reg)}
            </Link>
          </Button>
        </div>
      )}
      {!vehicles.length ? (
        !reg && <EmptyState icon={CarFrontIcon} title="No vehicles yet" description="Vehicles are added when you create a job card." />
      ) : (
        <>
          {!reg && <h2 className="mb-3 text-sm font-semibold tracking-wide text-muted-foreground uppercase">Recently updated</h2>}
          <ul className="grid gap-2 lg:grid-cols-2">
            {vehicles.map((v) => (
              <li key={v.id}>
                <Link
                  href={`/vehicles/${v.id}`}
                  className="flex min-h-20 flex-wrap items-center gap-4 rounded-xl border bg-card p-4 transition-colors hover:border-white/15 hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
                >
                  <Plate reg={v.reg} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{vehicleTitle(v)}</p>
                    <p className="truncate text-sm text-muted-foreground">{v.customer?.name ?? "No owner on record"}</p>
                  </div>
                  <VehicleStatusChips motExpiry={v.mot_expiry_date} motStatus={v.mot_status} taxDue={null} taxStatus={null} />
                  <ChevronRightIcon className="size-5 text-muted-foreground" />
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
      {reg && !vehicles.length && (
        <EmptyState icon={SearchXIcon} title="Nothing similar" description="Check the plate, or start a job to add this vehicle." className="mt-2" />
      )}
    </>
  );
}
