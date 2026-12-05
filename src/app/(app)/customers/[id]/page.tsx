import { LoadError } from "@/components/records/load-error";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CarFrontIcon, ClipboardListIcon, ClipboardPlusIcon, MailIcon, PhoneIcon } from "lucide-react";
import { PageHeader } from "@/components/shell/page-header";
import { Section } from "@/components/form/field";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Plate } from "@/components/brand/plate";
import { VehicleStatusChips } from "@/components/records/vehicle-status";
import { JOB_LIST_SELECT, JobList, type JobListItem } from "@/components/records/job-list";
import { EmptyState } from "@/components/records/empty-state";
import { requireStaff } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { formatDate, vehicleTitle, type Customer, type Vehicle } from "@/lib/records";
import { CustomerForm } from "../customer-form";

export const metadata: Metadata = { title: "Customer" };

export default function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<Skeleton className="h-96 rounded-2xl" />}>
      <CustomerDetail params={params} />
    </Suspense>
  );
}

async function CustomerDetail({ params }: { params: Promise<{ id: string }> }) {
  await requireStaff();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();
  const [{ data: customer }, { data: vehicles }, { data: jobs, error: jobsError }] = await Promise.all([
    supabase.from("customers").select("*").eq("id", id).maybeSingle<Customer>(),
    supabase.from("vehicles").select("*").eq("customer_id", id).order("updated_at", { ascending: false }),
    supabase
      .from("jobs")
      .select(JOB_LIST_SELECT)
      .eq("customer_id", id)
      .order("date_in", { ascending: false })
      .limit(50),
  ]);
  if (!customer) notFound();

  return (
    <div className="animate-rise">
      <PageHeader
        eyebrow={`Customer since ${formatDate(customer.created_at, { month: "long", year: "numeric" })}`}
        title={customer.name}
        description={
          <span className="flex flex-wrap gap-x-5 gap-y-1">
            {customer.phone && (
              <a href={`tel:${customer.phone.replace(/\s/g, "")}`} className="inline-flex items-center gap-1.5 hover:text-foreground">
                <PhoneIcon className="size-4" /> {customer.phone}
              </a>
            )}
            {customer.email && (
              <a href={`mailto:${customer.email}`} className="inline-flex items-center gap-1.5 hover:text-foreground">
                <MailIcon className="size-4" /> {customer.email}
              </a>
            )}
          </span>
        }
        actions={
          <Button asChild size="lg">
            <Link href={`/jobs/new?customer=${customer.id}`}>
              <ClipboardPlusIcon /> New job card
            </Link>
          </Button>
        }
      />
      <div className="grid gap-6 xl:grid-cols-[1fr_1.1fr]">
        <div className="grid content-start gap-6">
          <Section title="Vehicles" description="Cars this customer currently owns.">
            {!vehicles?.length ? (
              <EmptyState icon={CarFrontIcon} title="No vehicles" description="Vehicles are linked when you create a job card." className="py-8" />
            ) : (
              <ul className="grid gap-2">
                {(vehicles as Vehicle[]).map((v) => (
                  <li key={v.id}>
                    <Link
                      href={`/vehicles/${v.id}`}
                      className="flex flex-wrap items-center gap-4 rounded-xl border bg-black/20 p-3.5 transition-colors hover:border-white/15 hover:bg-accent"
                    >
                      <Plate reg={v.reg} />
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold">{vehicleTitle(v)}</p>
                        <p className="text-sm text-muted-foreground">{[v.colour, v.year].filter(Boolean).join(" · ") || "No details yet"}</p>
                      </div>
                      <VehicleStatusChips motExpiry={v.mot_expiry_date} motStatus={v.mot_status} taxDue={v.tax_due_date} taxStatus={v.tax_status} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Section>
          <Section title="Job history">
            {jobsError ? (
              <LoadError what="this customer's jobs" />
            ) : !jobs?.length ? (
              <EmptyState icon={ClipboardListIcon} title="No jobs yet" className="py-8" />
            ) : (
              <JobList jobs={jobs as unknown as JobListItem[]} show="vehicle" />
            )}
          </Section>
        </div>
        <Section title="Details">
          <CustomerForm customer={customer} key={customer.id} />
        </Section>
      </div>
    </div>
  );
}
