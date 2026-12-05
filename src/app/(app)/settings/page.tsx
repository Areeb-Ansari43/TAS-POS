import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/shell/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { requireAdmin } from "@/lib/auth/session";
import { getSettings, logoUrl } from "@/lib/settings";
import { createClient } from "@/lib/supabase/server";
import { env } from "@/lib/env";
import { SettingsForm, type StaffRow } from "./settings-form";

export const metadata: Metadata = { title: "Settings" };

export default function SettingsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  return (
    <div className="animate-rise">
      <PageHeader
        eyebrow="Admin"
        title="Settings"
        description="Everything on your invoices comes from here. Changes are saved to the audit log."
      />
      <Suspense
        fallback={
          <div className="grid gap-6">
            <Skeleton className="h-12 w-full max-w-3xl rounded-xl" />
            <Skeleton className="h-[28rem] w-full rounded-2xl" />
          </div>
        }
      >
        <SettingsLoader searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function SettingsLoader({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const me = await requireAdmin();
  const supabase = await createClient();
  const [settings, { tab }, { data: counter }, { data: staff }, { count: issued }] = await Promise.all([
    getSettings(),
    searchParams,
    supabase.from("document_counters").select("next_value").eq("kind", "invoice").single(),
    supabase.from("staff_profiles").select("id, name, email, role, active, created_at").order("created_at"),
    supabase.from("invoices").select("id", { count: "exact", head: true }).not("invoice_number", "is", null),
  ]);

  return (
    <SettingsForm
      initialTab={tab}
      settings={settings}
      logo={logoUrl(settings.logo_path)}
      invoiceNextNumber={Number(counter?.next_value ?? 1)}
      numberingLocked={(issued ?? 0) > 0}
      staff={(staff ?? []) as StaffRow[]}
      meId={me.id}
      sumupKeys={{ apiKey: !!env.sumup.apiKey, affiliate: !!(env.sumup.affiliateKey && env.sumup.affiliateAppId) }}
    />
  );
}
