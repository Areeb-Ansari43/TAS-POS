import type { Metadata } from "next";
import { Suspense } from "react";
import { LaptopIcon, LogOutIcon, MailIcon, ShieldCheckIcon, UserIcon } from "lucide-react";
import { PageHeader } from "@/components/shell/page-header";
import { Section } from "@/components/form/field";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { requireStaff } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { RevokeButton } from "./revoke-button";
import { signOutEverywhereAction } from "./actions";

export const metadata: Metadata = { title: "Account & security" };

const fmt = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/London" });

export default function AccountPage() {
  return (
    <div className="animate-rise">
      <PageHeader eyebrow="You" title="Account & security" />
      <Suspense fallback={<Skeleton className="h-96 rounded-2xl" />}>
        <AccountContent />
      </Suspense>
    </div>
  );
}

async function AccountContent() {
  const staff = await requireStaff();
  const supabase = await createClient();
  const { data: devices } = await supabase
    .from("trusted_devices")
    .select("id, label, created_at, last_used_at, expires_at, revoked_at")
    .is("revoked_at", null)
    .gt("expires_at", new Date().toISOString())
    .order("last_used_at", { ascending: false });

  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <Section title="Profile">
        <dl className="grid gap-4">
          <div className="flex items-center gap-3">
            <UserIcon className="size-5 text-muted-foreground" />
            <dt className="sr-only">Name</dt>
            <dd className="font-semibold">{staff.name}</dd>
            <Badge variant={staff.role === "admin" ? "default" : "secondary"} className="capitalize">
              {staff.role}
            </Badge>
          </div>
          <div className="flex items-center gap-3">
            <MailIcon className="size-5 text-muted-foreground" />
            <dt className="sr-only">Email</dt>
            <dd>{staff.email}</dd>
          </div>
          <div className="flex items-center gap-3">
            <ShieldCheckIcon className="size-5 text-success" />
            <dt className="sr-only">Two-step sign-in</dt>
            <dd>Two-step sign-in is on (emailed code)</dd>
          </div>
        </dl>
        <p className="mt-6 text-sm text-muted-foreground">To change your name, email or password, ask an admin.</p>
      </Section>

      <Section title="Trusted devices" description="These skip the emailed code for 30 days after you sign in on them.">
        {devices?.length ? (
          <ul className="grid gap-2">
            {devices.map((d) => (
              <li key={d.id} className="flex items-center gap-3 rounded-xl border bg-shade/20 p-3 pl-4">
                <LaptopIcon className="size-5 shrink-0 text-muted-foreground" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{d.label ?? "Device"}</p>
                  <p className="text-xs text-muted-foreground">
                    Last used {fmt.format(new Date(d.last_used_at))} · until {fmt.format(new Date(d.expires_at))}
                  </p>
                </div>
                <RevokeButton id={d.id} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
            No trusted devices. You&apos;ll get a code every time you sign in.
          </p>
        )}
        <form action={signOutEverywhereAction} className="mt-6 border-t pt-6">
          <Button type="submit" variant="outline" className="w-full sm:w-auto">
            <LogOutIcon /> Sign out of every device
          </Button>
          <p className="mt-2 text-xs text-muted-foreground">Use this if a device is lost or someone else knows your password.</p>
        </form>
      </Section>
    </div>
  );
}
