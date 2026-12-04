import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ChevronRightIcon, MailIcon, PhoneIcon, SearchIcon, UserPlusIcon, UsersIcon } from "lucide-react";
import { PageHeader } from "@/components/shell/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Plate } from "@/components/brand/plate";
import { EmptyState } from "@/components/records/empty-state";
import { requireStaff } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { phoneDigits } from "@/lib/records";

export const metadata: Metadata = { title: "Customers" };

export default function CustomersPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  return (
    <div className="animate-rise">
      <PageHeader
        eyebrow="Records"
        title="Customers"
        description="Everyone you've done work for, with their vehicles and history."
        actions={
          <Button asChild size="lg">
            <Link href="/customers/new">
              <UserPlusIcon /> New customer
            </Link>
          </Button>
        }
      />
      <Suspense fallback={<ListSkeleton />}>
        <CustomerList searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function CustomerList({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  await requireStaff();
  const q = ((await searchParams).q ?? "").trim().slice(0, 80);
  const supabase = await createClient();
  let query = supabase
    .from("customers")
    .select("id, name, phone, email, postcode, vehicles(reg)")
    .order("name")
    .limit(100);
  if (q) {
    const like = `%${q.replace(/[%_,()]/g, " ")}%`;
    const digits = phoneDigits(q);
    const ors = [`name.ilike.${like}`, `email.ilike.${like}`, `postcode.ilike.${like}`];
    if (digits.length >= 4) ors.push(`phone.ilike.%${digits.slice(-6).split("").join("%")}%`);
    query = query.or(ors.join(","));
  }
  const { data: customers } = await query;

  return (
    <>
      <form className="relative mb-6 max-w-xl" role="search">
        <SearchIcon className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-muted-foreground" />
        <Input name="q" defaultValue={q} placeholder="Search name, phone, email or postcode" className="h-12 pl-11 text-base" aria-label="Search customers" />
      </form>
      {!customers?.length ? (
        <EmptyState
          icon={UsersIcon}
          title={q ? "No matches" : "No customers yet"}
          description={q ? `Nothing matches “${q}”.` : "Customers are added when you create a job card, or add one now."}
          action={
            <Button asChild>
              <Link href="/customers/new">
                <UserPlusIcon /> New customer
              </Link>
            </Button>
          }
        />
      ) : (
        <ul className="grid gap-2">
          {customers.map((c) => (
            <li key={c.id}>
              <Link
                href={`/customers/${c.id}`}
                className="flex min-h-16 items-center gap-4 rounded-xl border bg-card px-4 py-3 transition-colors hover:border-white/15 hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
              >
                <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-white/5 font-display text-base font-bold">
                  {c.name.split(/\s+/).map((x: string) => x[0]).slice(0, 2).join("").toUpperCase()}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{c.name}</p>
                  <p className="flex flex-wrap gap-x-4 text-sm text-muted-foreground">
                    {c.phone && (
                      <span className="inline-flex items-center gap-1">
                        <PhoneIcon className="size-3.5" />
                        {c.phone}
                      </span>
                    )}
                    {c.email && (
                      <span className="inline-flex min-w-0 items-center gap-1 truncate">
                        <MailIcon className="size-3.5" />
                        {c.email}
                      </span>
                    )}
                  </p>
                </div>
                <div className="hidden flex-wrap justify-end gap-1.5 md:flex">
                  {(c.vehicles as { reg: string }[]).slice(0, 3).map((v) => (
                    <Plate key={v.reg} reg={v.reg} size="sm" />
                  ))}
                </div>
                <ChevronRightIcon className="size-5 shrink-0 text-muted-foreground" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function ListSkeleton() {
  return (
    <div className="grid gap-2">
      <Skeleton className="mb-4 h-12 max-w-xl" />
      {Array.from({ length: 6 }).map((_, i) => (
        <Skeleton key={i} className="h-16 rounded-xl" />
      ))}
    </div>
  );
}
