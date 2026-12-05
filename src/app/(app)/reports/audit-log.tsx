import Link from "next/link";
import { SearchIcon, ShieldCheckIcon } from "lucide-react";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/records/empty-state";
import { requireAdmin } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/records";
import { cn } from "@/lib/utils";

type Entry = { id: number; user_id: string | null; action: string; entity: string; entity_id: string | null; details: Record<string, unknown> | null; created_at: string };

const HREF: Record<string, (id: string) => string> = {
  job: (id) => `/jobs/${id}`,
  invoice: (id) => `/invoices/${id}`,
  customer: (id) => `/customers/${id}`,
  vehicle: (id) => `/vehicles/${id}`,
};
const tone = (a: string) => (a.includes("fail") || a.includes("void") || a.includes("refund") ? "text-warning" : a.startsWith("auth") ? "text-sky-300" : a.startsWith("payment") ? "text-success" : "text-foreground");

function summary(d: Record<string, unknown> | null) {
  if (!d) return "";
  return Object.entries(d)
    .filter(([, v]) => v !== null && v !== undefined && typeof v !== "object")
    .slice(0, 5)
    .map(([k, v]) => `${k.replace(/_/g, " ")}: ${String(v).slice(0, 40)}`)
    .join(" · ");
}

/** Admin only: who did what, newest first. The log itself can't be edited. */
export async function AuditLog({ q }: { q: string }) {
  await requireAdmin();
  const supabase = await createClient();
  const term = q.trim().slice(0, 40).replace(/[%,()*]/g, "");
  let query = supabase.from("audit_log").select("id, user_id, action, entity, entity_id, details, created_at").order("created_at", { ascending: false }).limit(200);
  if (term) query = query.or(`action.ilike.%${term}%,entity.ilike.%${term}%`);
  const [{ data }, { data: team }] = await Promise.all([query, supabase.from("staff_profiles").select("id, name")]);
  const names = new Map((team ?? []).map((s) => [s.id as string, s.name as string]));
  const rows = (data ?? []) as Entry[];

  return (
    <div className="grid gap-4">
      <form action="/reports" className="relative max-w-sm">
        <input type="hidden" name="tab" value="audit" />
        <SearchIcon className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input name="q" defaultValue={q} placeholder="Filter, e.g. payment, refund, sign-in" className="h-11 pl-10" aria-label="Filter the audit log" />
      </form>
      {!rows.length ? (
        <EmptyState icon={ShieldCheckIcon} title="Nothing logged" description={term ? `No entries match “${term}”.` : "Actions appear here as staff use the till."} />
      ) : (
        <ol className="grid gap-1.5">
          {rows.map((e, i) => {
            const href = e.entity_id && HREF[e.entity] ? HREF[e.entity](e.entity_id) : null;
            return (
              <li key={e.id} className="animate-rise grid gap-x-4 gap-y-0.5 rounded-xl border bg-card px-4 py-2.5 text-sm sm:grid-cols-[9.5rem_9rem_1fr]" style={{ animationDelay: `${Math.min(i, 15) * 20}ms` }}>
                <span className="text-muted-foreground tabular-nums">{formatDateTime(e.created_at)}</span>
                <span className="truncate font-semibold">{e.user_id ? (names.get(e.user_id) ?? "Former staff") : "System"}</span>
                <span className="min-w-0">
                  <span className={cn("font-mono font-semibold", tone(e.action))}>{e.action}</span>
                  {href ? (
                    <Link href={href} className="ml-2 text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
                      open {e.entity}
                    </Link>
                  ) : null}
                  {summary(e.details) && <span className="block truncate text-xs text-muted-foreground">{summary(e.details)}</span>}
                </span>
              </li>
            );
          })}
        </ol>
      )}
      <p className="text-xs text-muted-foreground">Showing the latest 200 entries. The log can&apos;t be edited or deleted, even by admins.</p>
    </div>
  );
}
