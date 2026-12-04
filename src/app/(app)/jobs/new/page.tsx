import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/shell/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { requireStaff } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { normaliseReg } from "@/lib/reg";
import { NewJobForm } from "./new-job-form";

export const metadata: Metadata = { title: "New job card" };

export default function NewJobPage({ searchParams }: { searchParams: Promise<{ reg?: string; customer?: string }> }) {
  return (
    <div className="animate-rise">
      <PageHeader eyebrow="Job cards" title="New job card" description="Reg first, then who it belongs to and what's wrong. Takes under a minute." />
      <Suspense fallback={<Skeleton className="h-[32rem] rounded-2xl" />}>
        <Loader searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Loader({ searchParams }: { searchParams: Promise<{ reg?: string; customer?: string }> }) {
  await requireStaff();
  const sp = await searchParams;
  const reg = normaliseReg(sp.reg ?? "").slice(0, 10);
  let customer = null;
  if (sp.customer && /^[0-9a-f-]{36}$/i.test(sp.customer)) {
    const supabase = await createClient();
    const { data } = await supabase.from("customers").select("id, name, phone, email, postcode").eq("id", sp.customer).maybeSingle();
    customer = data;
  }
  return <NewJobForm initialReg={reg} initialCustomer={customer} />;
}
